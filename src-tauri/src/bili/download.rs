//! 单并发下载调度：DASH 拉流 + ffmpeg mux + 暂停/取消

use serde_json::json;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tauri::path::BaseDirectory;
use uuid::Uuid;

use super::api;
use super::auth;
use super::cache;
use super::http::{bili_referer, desktop_ua, shared_client};
use super::{DownloadTaskDto, DownloadTaskStatus};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

struct TaskControl {
    pause: AtomicBool,
    cancel: AtomicBool,
}

struct Scheduler {
    tasks: HashMap<String, DownloadTaskDto>,
    /// taskId -> control
    controls: HashMap<String, Arc<TaskControl>>,
    active_id: Option<String>,
    /// 待降级确认的任务
    pending_downgrade: HashMap<String, u32>,
}

impl Scheduler {
    fn new() -> Self {
        Self {
            tasks: HashMap::new(),
            controls: HashMap::new(),
            active_id: None,
            pending_downgrade: HashMap::new(),
        }
    }
}

fn scheduler() -> &'static Mutex<Scheduler> {
    static S: OnceLock<Mutex<Scheduler>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(Scheduler::new()))
}

fn emit_status(app: &AppHandle, task: &DownloadTaskDto) {
    let _ = app.emit(
        "download-status",
        json!({
            "taskId": task.id,
            "status": task.status,
        }),
    );
}

fn emit_progress(app: &AppHandle, task_id: &str, percent: f64, message: &str, status: Option<DownloadTaskStatus>) {
    let mut payload = json!({
        "taskId": task_id,
        "progressPercent": percent,
        "progressMessage": message,
    });
    if let Some(s) = status {
        payload["status"] = json!(s);
    }
    let _ = app.emit("download-progress", payload);
}

fn resolve_ffmpeg(app: &AppHandle) -> String {
    if let Ok(p) = app.path().resolve("lib/ffmpeg.exe", BaseDirectory::Resource) {
        if p.exists() {
            if let Some(s) = p.to_str() {
                return s.to_string();
            }
        }
    }
    "ffmpeg".to_string()
}

fn command_no_window(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn list_tasks_locked(s: &Scheduler) -> Vec<DownloadTaskDto> {
    let mut v: Vec<_> = s.tasks.values().cloned().collect();
    v.sort_by_key(|t| std::cmp::Reverse(t.created_at));
    v
}

pub fn list_tasks() -> Vec<DownloadTaskDto> {
    let s = scheduler().lock().unwrap();
    list_tasks_locked(&s)
}

pub fn get_task(task_id: &str) -> Option<DownloadTaskDto> {
    scheduler().lock().unwrap().tasks.get(task_id).cloned()
}

/// 提交下载；未登录 → suspended
pub async fn submit(
    app: AppHandle,
    input: Option<String>,
    bvid: Option<String>,
    page: u32,
    qn: Option<u32>,
    in_point: Option<f64>,
    out_point: Option<f64>,
    source: Option<String>,
) -> Result<String, String> {
    let _ = auth::validate_session(&app, true).await;
    let session = auth::load_session(&app);
    let logged_in = session.is_logged_in && session.valid;

    let raw = input
        .clone()
        .or(bvid.clone())
        .ok_or_else(|| "缺少 input 或 bvid".to_string())?;

    let resolved = api::resolve(&app, &raw).await?;
    let bvid = resolved["bvid"]
        .as_str()
        .ok_or_else(|| "解析失败".to_string())?
        .to_string();
    let title = resolved["title"].as_str().unwrap_or(&bvid).to_string();
    let cover_url = resolved["coverUrl"].as_str().map(|s| s.to_string());
    let pages = resolved["pages"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if pages.is_empty() {
        return Err("无分 P".to_string());
    }

    let suggested = resolved["suggestedPage"].as_u64().map(|p| p as u32);
    let page = if source.as_deref() == Some("scheme") {
        page.max(1)
    } else {
        suggested.unwrap_or(page).max(1)
    };

    let page_obj = pages
        .iter()
        .find(|p| p["page"].as_u64() == Some(page as u64))
        .or_else(|| pages.first())
        .ok_or_else(|| "分 P 无效".to_string())?;
    let cid = page_obj["cid"]
        .as_str()
        .ok_or_else(|| "缺少 cid".to_string())?
        .to_string();
    let part = page_obj["part"].as_str().unwrap_or("").to_string();
    let display_title = if part.is_empty() {
        title.clone()
    } else {
        format!("{} - {}", title, part)
    };

    let qn = match qn {
        Some(q) => q,
        None => {
            let list = api::list_qualities(&app, &bvid, &cid).await?;
            let qualities: Vec<super::VideoQuality> = list
                .get("qualities")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            super::pick_max_qn(&qualities).ok_or_else(|| {
                "无法自动选择画质：未获取到可用档位（可能需要登录或被风控）".to_string()
            })?
        }
    };

    // 缓存命中
    if let Some(hit) = cache::find_hit(&app, &bvid, &cid, qn) {
        let id = Uuid::new_v4().to_string();
        let now = now_ms();
        let task = DownloadTaskDto {
            id: id.clone(),
            bvid,
            page,
            cid,
            title: display_title,
            cover_url,
            target_qn: qn,
            effective_qn: Some(qn),
            status: DownloadTaskStatus::Completed,
            progress_percent: 100.0,
            progress_message: "已命中缓存".to_string(),
            error_log: None,
            cache_key: Some(hit.cache_key),
            local_path: Some(hit.file_path),
            pending_in: in_point,
            pending_out: out_point,
            created_at: now,
            updated_at: now,
        };
        {
            let mut s = scheduler().lock().unwrap();
            s.tasks.insert(id.clone(), task.clone());
        }
        emit_status(&app, &task);
        let _ = app.emit(
            "download-completed",
            json!({
                "taskId": id,
                "localPath": task.local_path,
                "effectiveQn": qn,
                "pendingIn": in_point,
                "pendingOut": out_point,
            }),
        );
        return Ok(id);
    }

    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    let status = if logged_in {
        DownloadTaskStatus::Queued
    } else {
        DownloadTaskStatus::Suspended
    };

    let task = DownloadTaskDto {
        id: id.clone(),
        bvid,
        page,
        cid,
        title: display_title,
        cover_url,
        target_qn: qn,
        effective_qn: None,
        status,
        progress_percent: 0.0,
        progress_message: if logged_in {
            "排队中".to_string()
        } else {
            "未登录，已挂起".to_string()
        },
        error_log: None,
        cache_key: None,
        local_path: None,
        pending_in: in_point,
        pending_out: out_point,
        created_at: now,
        updated_at: now,
    };

    {
        let mut s = scheduler().lock().unwrap();
        s.tasks.insert(id.clone(), task.clone());
        s.controls.insert(
            id.clone(),
            Arc::new(TaskControl {
                pause: AtomicBool::new(false),
                cancel: AtomicBool::new(false),
            }),
        );
    }
    emit_status(&app, &task);
    let _ = source;

    if logged_in {
        kick(app);
    }
    Ok(id)
}

pub fn continue_guest(app: AppHandle, task_id: &str) -> Result<(), String> {
    {
        let mut s = scheduler().lock().unwrap();
        let task = s
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| "任务不存在".to_string())?;
        if task.status != DownloadTaskStatus::Suspended {
            return Err("任务不在挂起状态".to_string());
        }
        task.target_qn = 32;
        task.status = DownloadTaskStatus::Queued;
        task.progress_message = "排队中（游客 480P）".to_string();
        task.updated_at = now_ms();
        emit_status(&app, task);
    }
    kick(app);
    Ok(())
}

pub fn resume_after_login(app: AppHandle, task_id: &str) -> Result<(), String> {
    {
        let mut s = scheduler().lock().unwrap();
        let task = s
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| "任务不存在".to_string())?;
        if task.status != DownloadTaskStatus::Suspended {
            return Err("任务不在挂起状态".to_string());
        }
        task.status = DownloadTaskStatus::Queued;
        task.progress_message = "排队中".to_string();
        task.updated_at = now_ms();
        emit_status(&app, task);
    }
    kick(app);
    Ok(())
}

pub fn pause(app: AppHandle, task_id: &str) -> Result<(), String> {
    let mut kick_after = false;
    {
        let mut s = scheduler().lock().unwrap();
        let status = s
            .tasks
            .get(task_id)
            .map(|t| t.status)
            .ok_or_else(|| "任务不存在".to_string())?;
        match status {
            DownloadTaskStatus::Downloading => {
                if let Some(ctrl) = s.controls.get(task_id) {
                    ctrl.pause.store(true, Ordering::SeqCst);
                }
                if s.active_id.as_deref() == Some(task_id) {
                    s.active_id = None;
                }
                if let Some(task) = s.tasks.get_mut(task_id) {
                    task.status = DownloadTaskStatus::Paused;
                    task.progress_message = "已暂停".to_string();
                    task.updated_at = now_ms();
                    emit_status(&app, task);
                }
                kick_after = true;
            }
            DownloadTaskStatus::Queued => {
                if let Some(task) = s.tasks.get_mut(task_id) {
                    task.status = DownloadTaskStatus::Paused;
                    task.progress_message = "已暂停".to_string();
                    task.updated_at = now_ms();
                    emit_status(&app, task);
                }
            }
            _ => return Err("当前状态无法暂停".to_string()),
        }
    }
    if kick_after {
        kick(app);
    }
    Ok(())
}

pub fn resume(app: AppHandle, task_id: &str) -> Result<(), String> {
    {
        let mut s = scheduler().lock().unwrap();
        let status = s
            .tasks
            .get(task_id)
            .map(|t| t.status)
            .ok_or_else(|| "任务不存在".to_string())?;
        if status != DownloadTaskStatus::Paused {
            return Err("任务未暂停".to_string());
        }
        if let Some(ctrl) = s.controls.get(task_id) {
            ctrl.pause.store(false, Ordering::SeqCst);
        }
        if let Some(task) = s.tasks.get_mut(task_id) {
            task.status = DownloadTaskStatus::Queued;
            task.progress_message = "排队中".to_string();
            task.updated_at = now_ms();
            emit_status(&app, task);
        }
    }
    kick(app);
    Ok(())
}

pub fn cancel(app: AppHandle, task_id: &str) -> Result<(), String> {
    {
        let mut s = scheduler().lock().unwrap();
        let status = s
            .tasks
            .get(task_id)
            .map(|t| t.status)
            .ok_or_else(|| "任务不存在".to_string())?;
        match status {
            DownloadTaskStatus::Completed
            | DownloadTaskStatus::Cancelled
            | DownloadTaskStatus::Cleared => {
                return Err("任务已结束".to_string());
            }
            _ => {}
        }
        if let Some(ctrl) = s.controls.get(task_id) {
            ctrl.cancel.store(true, Ordering::SeqCst);
            ctrl.pause.store(false, Ordering::SeqCst);
        }
        if s.active_id.as_deref() == Some(task_id) {
            s.active_id = None;
        }
        if let Some(task) = s.tasks.get_mut(task_id) {
            task.status = DownloadTaskStatus::Cancelled;
            task.progress_message = "已取消".to_string();
            task.updated_at = now_ms();
            emit_status(&app, task);
        }
    }
    kick(app);
    Ok(())
}

/// 从下载列表移除记录（进行中会先取消；不删缓存文件）
pub fn remove_task(app: AppHandle, task_id: &str) -> Result<(), String> {
    {
        let mut s = scheduler().lock().unwrap();
        let status = s.tasks.get(task_id).map(|t| t.status);
        let Some(status) = status else {
            return Err("任务不存在".to_string());
        };
        let active = matches!(
            status,
            DownloadTaskStatus::Queued
                | DownloadTaskStatus::Downloading
                | DownloadTaskStatus::Paused
                | DownloadTaskStatus::Suspended
        );
        if active {
            if let Some(ctrl) = s.controls.get(task_id) {
                ctrl.cancel.store(true, Ordering::SeqCst);
                ctrl.pause.store(false, Ordering::SeqCst);
            }
            if s.active_id.as_deref() == Some(task_id) {
                s.active_id = None;
            }
        }
        s.tasks.remove(task_id);
        s.controls.remove(task_id);
        s.pending_downgrade.remove(task_id);
    }
    let _ = app.emit(
        "download-status",
        json!({ "taskId": task_id, "status": "removed" }),
    );
    kick(app);
    Ok(())
}

pub fn redownload(_app: AppHandle, _task_id: &str, _qn: u32) -> Result<String, String> {
    Err("use async submit".to_string())
}

pub fn accept_downgrade(app: AppHandle, task_id: &str) -> Result<(), String> {
    let qn = {
        let mut s = scheduler().lock().unwrap();
        let qn = s
            .pending_downgrade
            .remove(task_id)
            .ok_or_else(|| "没有待降级任务".to_string())?;
        if let Some(task) = s.tasks.get_mut(task_id) {
            task.target_qn = qn;
            task.status = DownloadTaskStatus::Queued;
            task.progress_message = format!("降级到 qn={}，排队中", qn);
            task.updated_at = now_ms();
            emit_status(&app, task);
        }
        qn
    };
    let _ = qn;
    kick(app);
    Ok(())
}

pub fn open_convert(task_id: &str) -> Result<serde_json::Value, String> {
    let s = scheduler().lock().unwrap();
    let task = s
        .tasks
        .get(task_id)
        .ok_or_else(|| "任务不存在".to_string())?;
    if task.status == DownloadTaskStatus::Cleared {
        return Err("缓存已清理，请重新下载".to_string());
    }
    if task.status != DownloadTaskStatus::Completed {
        return Err("任务未完成".to_string());
    }
    let path = task
        .local_path
        .clone()
        .ok_or_else(|| "缺少本地路径".to_string())?;
    if !std::path::Path::new(&path).is_file() {
        return Err("缓存文件不存在".to_string());
    }
    Ok(json!({
        "ok": true,
        "sourcePath": path,
        "inPointSeconds": task.pending_in.unwrap_or(0.0),
        "outPointSeconds": task.pending_out.unwrap_or(0.0),
        "displayName": task.title,
    }))
}

fn kick(app: AppHandle) {
    let next = {
        let s = scheduler().lock().unwrap();
        if s.active_id.is_some() {
            return;
        }
        s.tasks
            .values()
            .filter(|t| t.status == DownloadTaskStatus::Queued)
            .min_by_key(|t| t.created_at)
            .map(|t| t.id.clone())
    };
    let Some(task_id) = next else { return };

    {
        let mut s = scheduler().lock().unwrap();
        if s.active_id.is_some() {
            return;
        }
        s.active_id = Some(task_id.clone());
        if let Some(task) = s.tasks.get_mut(&task_id) {
            task.status = DownloadTaskStatus::Downloading;
            task.progress_message = "下载中".to_string();
            task.updated_at = now_ms();
            emit_status(&app, task);
        }
    }

    let app2 = app.clone();
    let tid = task_id.clone();
    tauri::async_runtime::spawn(async move {
        let result = run_one(app2.clone(), tid.clone()).await;
        {
            let mut s = scheduler().lock().unwrap();
            if s.active_id.as_deref() == Some(&tid) {
                s.active_id = None;
            }
            if let Err(ref e) = result {
                if let Some(rest) = e.strip_prefix("QUALITY_DENIED:") {
                    let denied_qn: u32 = rest
                        .split('|')
                        .next()
                        .and_then(|s| s.parse().ok())
                        .unwrap_or(0);
                    let avail_hint = rest
                        .split("available:")
                        .nth(1)
                        .map(|s| s.split('|').next().unwrap_or(s).trim().to_string())
                        .filter(|s| !s.is_empty());
                    let readable = match &avail_hint {
                        Some(a) => format!(
                            "无法取得所选画质（qn={}）。当前可下载：{}。可降级或换画质重试。",
                            denied_qn, a
                        ),
                        None => format!(
                            "无法取得所选画质（qn={}）。可能未登录、会话失效或接口未返回该档 DASH。",
                            denied_qn
                        ),
                    };
                    if let Some(task) = s.tasks.get_mut(&tid) {
                        if task.status != DownloadTaskStatus::Cancelled
                            && task.status != DownloadTaskStatus::Paused
                        {
                            task.status = DownloadTaskStatus::Failed;
                            task.error_log = Some(readable.clone());
                            task.progress_message = "画质不可用".to_string();
                            task.updated_at = now_ms();
                            emit_status(&app2, task);
                            let _ = app2.emit(
                                "download-failed",
                                json!({
                                    "taskId": tid,
                                    "errorLog": readable,
                                    "qualityDenied": true,
                                    "deniedQn": denied_qn,
                                    "available": avail_hint,
                                }),
                            );
                        }
                    }
                } else if let Some(task) = s.tasks.get_mut(&tid) {
                    if task.status != DownloadTaskStatus::Cancelled
                        && task.status != DownloadTaskStatus::Paused
                    {
                        task.status = DownloadTaskStatus::Failed;
                        task.error_log = Some(e.clone());
                        task.progress_message = "失败".to_string();
                        task.updated_at = now_ms();
                        emit_status(&app2, task);
                        let _ = app2.emit(
                            "download-failed",
                            json!({ "taskId": tid, "errorLog": e }),
                        );
                    }
                }
            }
        }
        kick(app2);
    });
}

async fn run_one(app: AppHandle, task_id: String) -> Result<(), String> {
    let ctrl = {
        let s = scheduler().lock().unwrap();
        s.controls
            .get(&task_id)
            .cloned()
            .ok_or_else(|| "无控制句柄".to_string())?
    };

    let (bvid, cid, qn, title) = {
        let s = scheduler().lock().unwrap();
        let t = s.tasks.get(&task_id).ok_or_else(|| "任务丢失".to_string())?;
        (
            t.bvid.clone(),
            t.cid.clone(),
            t.target_qn,
            t.title.clone(),
        )
    };

    if ctrl.cancel.load(Ordering::SeqCst) {
        return Err("cancelled".to_string());
    }

    emit_progress(&app, &task_id, 2.0, "请求播放地址…", None);

    let (video, audio, effective_qn) =
        match api::select_dash_streams(&app, &bvid, &cid, qn).await {
            Ok(v) => v,
            Err(e) if e.starts_with("QUALITY_DENIED:") => {
                // 计算可用最高档
                let list = api::list_qualities(&app, &bvid, &cid).await.ok();
                let max_qn = list
                    .as_ref()
                    .and_then(|v| v["qualities"].as_array())
                    .and_then(|arr| {
                        arr.iter()
                            .filter_map(|q| q["qn"].as_u64())
                            .map(|n| n as u32)
                            .max()
                    });
                if let Some(mq) = max_qn {
                    let mut s = scheduler().lock().unwrap();
                    s.pending_downgrade.insert(task_id.clone(), mq);
                }
                return Err(e);
            }
            Err(e) => return Err(e),
        };

    let root = cache::ensure_root_writable(&app)?;
    let out_path = cache::target_file_path(&root, &bvid, &cid, effective_qn);
    let tmp_dir = root.join(format!(".tmp_{}", task_id));
    fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;
    let v_path = tmp_dir.join("video.m4s");
    let a_path = tmp_dir.join("audio.m4s");

    emit_progress(&app, &task_id, 5.0, "下载视频流…", None);
    download_url_to_file(&app, &task_id, &ctrl, &video.base_url, &video.backup_url, &v_path, 5.0, 55.0)
        .await?;

    if ctrl.cancel.load(Ordering::SeqCst) {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err("cancelled".to_string());
    }
    while ctrl.pause.load(Ordering::SeqCst) {
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        if ctrl.cancel.load(Ordering::SeqCst) {
            let _ = fs::remove_dir_all(&tmp_dir);
            return Err("cancelled".to_string());
        }
    }

    emit_progress(&app, &task_id, 55.0, "下载音频流…", None);
    download_url_to_file(&app, &task_id, &ctrl, &audio.base_url, &audio.backup_url, &a_path, 55.0, 85.0)
        .await?;

    if ctrl.cancel.load(Ordering::SeqCst) {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err("cancelled".to_string());
    }

    emit_progress(&app, &task_id, 88.0, "合并音视频…", None);
    let ffmpeg = resolve_ffmpeg(&app);
    mux_av(&ffmpeg, &v_path, &a_path, &out_path)?;

    let meta = fs::metadata(&out_path).map_err(|e| e.to_string())?;
    let key = cache::cache_key(&bvid, &cid, effective_qn);
    cache::register_entry(
        &app,
        cache::VideoCacheEntry {
            cache_key: key.clone(),
            bvid: bvid.clone(),
            cid: cid.clone(),
            page: {
                let s = scheduler().lock().unwrap();
                s.tasks.get(&task_id).map(|t| t.page).unwrap_or(1)
            },
            qn: effective_qn,
            file_path: out_path.to_string_lossy().to_string(),
            file_size: meta.len(),
            completed_at: now_ms(),
            last_access_at: None,
            title,
        },
    )?;

    let _ = fs::remove_dir_all(&tmp_dir);

    let (pending_in, pending_out, local) = {
        let mut s = scheduler().lock().unwrap();
        let task = s
            .tasks
            .get_mut(&task_id)
            .ok_or_else(|| "任务丢失".to_string())?;
        if task.status == DownloadTaskStatus::Cancelled {
            return Err("cancelled".to_string());
        }
        task.status = DownloadTaskStatus::Completed;
        task.progress_percent = 100.0;
        task.progress_message = "已完成".to_string();
        task.effective_qn = Some(effective_qn);
        task.cache_key = Some(key);
        task.local_path = Some(out_path.to_string_lossy().to_string());
        task.updated_at = now_ms();
        emit_status(&app, task);
        emit_progress(&app, &task_id, 100.0, "已完成", Some(DownloadTaskStatus::Completed));
        (
            task.pending_in,
            task.pending_out,
            task.local_path.clone(),
        )
    };

    let _ = app.emit(
        "download-completed",
        json!({
            "taskId": task_id,
            "localPath": local,
            "effectiveQn": effective_qn,
            "pendingIn": pending_in,
            "pendingOut": pending_out,
        }),
    );
    Ok(())
}

async fn download_url_to_file(
    app: &AppHandle,
    task_id: &str,
    ctrl: &TaskControl,
    primary: &str,
    backups: &[String],
    dest: &PathBuf,
    progress_lo: f64,
    progress_hi: f64,
) -> Result<(), String> {
    let mut urls = vec![primary.to_string()];
    urls.extend(backups.iter().cloned());
    let mut last_err = String::from("下载失败");

    for url in urls {
        match try_download(app, task_id, ctrl, &url, dest, progress_lo, progress_hi).await {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = e;
                if ctrl.cancel.load(Ordering::SeqCst) {
                    return Err("cancelled".to_string());
                }
            }
        }
    }
    Err(last_err)
}

async fn try_download(
    app: &AppHandle,
    task_id: &str,
    ctrl: &TaskControl,
    url: &str,
    dest: &PathBuf,
    progress_lo: f64,
    progress_hi: f64,
) -> Result<(), String> {
    let client = shared_client();
    let mut req = client
        .get(url)
        .header(reqwest::header::USER_AGENT, desktop_ua())
        .header(reqwest::header::REFERER, bili_referer());
    if let Some(c) = auth::load_session(app).cookie_header() {
        req = req.header(reqwest::header::COOKIE, c);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;

    if ctrl.cancel.load(Ordering::SeqCst) {
        return Err("cancelled".to_string());
    }
    while ctrl.pause.load(Ordering::SeqCst) {
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
        if ctrl.cancel.load(Ordering::SeqCst) {
            return Err("cancelled".to_string());
        }
    }

    let mut f = File::create(dest).map_err(|e| e.to_string())?;
    f.write_all(&bytes).map_err(|e| e.to_string())?;

    let pct = if total > 0 {
        progress_lo + (progress_hi - progress_lo) * (bytes.len() as f64 / total as f64).min(1.0)
    } else {
        progress_hi
    };
    emit_progress(app, task_id, pct, "下载中…", None);
    Ok(())
}

fn mux_av(ffmpeg: &str, video: &PathBuf, audio: &PathBuf, out: &PathBuf) -> Result<(), String> {
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let status = command_no_window(ffmpeg)
        .args([
            "-y",
            "-i",
            video.to_str().unwrap_or(""),
            "-i",
            audio.to_str().unwrap_or(""),
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            out.to_str().unwrap_or(""),
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .status()
        .map_err(|e| format!("启动 ffmpeg 失败: {}", e))?;
    if !status.success() {
        return Err(format!("ffmpeg mux 失败: {:?}", status.code()));
    }
    Ok(())
}

pub fn mark_cleared_for_keys(keys: &[String]) {
    let mut s = scheduler().lock().unwrap();
    for task in s.tasks.values_mut() {
        if let Some(ref k) = task.cache_key {
            if keys.iter().any(|x| x == k) {
                task.status = DownloadTaskStatus::Cleared;
                task.local_path = None;
                task.progress_message = "缓存已清理".to_string();
                task.updated_at = now_ms();
            }
        }
    }
}
