//! Tauri commands (Phase 2 + Phase 3 + Phase 4). See specs/001-giflow/contracts/tauri-commands-events.md

mod bili;
mod tray;

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::path::BaseDirectory;
use tauri::WindowEvent;
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(target_os = "windows")]
use tauri::{utils::config::WindowEffectsConfig, window::Color};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use tracing_subscriber::fmt::format::FmtSpan;
use tracing_subscriber::{fmt, prelude::*, EnvFilter};

/// 开发：当前工作目录/logs；发布：exe 同目录/logs
fn logs_dir() -> PathBuf {
    #[cfg(debug_assertions)]
    {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join("logs")
    }
    #[cfg(not(debug_assertions))]
    {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(PathBuf::from))
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
            .join("logs")
    }
}

fn today_yyyy_mm_dd() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

/// 按日滚动的日志 writer：写前检查日期，必要时切换到 YYYY-MM-DD_<prefix>.log
struct DayRotateWriter {
    dir: PathBuf,
    prefix: &'static str,
    /// (yyyy-mm-dd, file handle)
    state: Mutex<(String, Option<fs::File>)>,
}

impl DayRotateWriter {
    fn new(dir: PathBuf, prefix: &'static str) -> Self {
        Self { dir, prefix, state: Mutex::new((String::new(), None)) }
    }
}

impl Write for DayRotateWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let today = today_yyyy_mm_dd();
        let mut state = self.state.lock().map_err(|_| io::Error::new(io::ErrorKind::Other, "lock"))?;
        // 日期变化时切换到新的日志文件，避免跨天写入同一文件
        if state.0 != today {
            state.1 = None;
            state.0 = today.clone();
            let path = self.dir.join(format!("{}-{}.log", today, self.prefix));
            state.1 = Some(fs::OpenOptions::new().create(true).append(true).open(&path)?);
        }
        if let Some(ref mut f) = state.1 {
            f.write(buf)
        } else {
            Ok(buf.len())
        }
    }
    fn flush(&mut self) -> io::Result<()> {
        let mut state = self.state.lock().map_err(|_| io::Error::new(io::ErrorKind::Other, "lock"))?;
        if let Some(ref mut f) = state.1 {
            f.flush()
        } else {
            Ok(())
        }
    }
}

unsafe impl Send for DayRotateWriter {}

/// CLI 传入的 --debug，供 get_app_settings 与 init_tracing 使用
pub struct CliDebugState {
    pub cli_debug: bool,
}

/// 初始化 tracing：stdout + 按日文件 YYYY-MM-DD_backend.log；级别由 cli_debug / RUST_LOG 决定。
/// 默认将 tao 事件循环的日志压到 error，避免 Windows 上常见的 NewEvents/RedrawEventsCleared 顺序警告刷屏（不影响运行）。
fn init_tracing(cli_debug: bool) -> tracing_appender::non_blocking::WorkerGuard {
    let dir = logs_dir();
    let _ = fs::create_dir_all(&dir);
    let file_writer = DayRotateWriter::new(dir.clone(), "backend");
    let (non_blocking, guard) = tracing_appender::non_blocking(file_writer);
    let filter = if cli_debug || cfg!(debug_assertions) {
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("debug,tao=error"))
    } else {
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,tao=error"))
    };
    tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer().with_writer(std::io::stdout).with_span_events(FmtSpan::CLOSE))
        .with(fmt::layer().with_writer(non_blocking).with_ansi(false).with_span_events(FmtSpan::CLOSE))
        .init();
    tracing::info!(log_dir = %dir.display(), "logging initialized");
    guard
}

// ---------- Response types (contract shapes) ----------

#[derive(Serialize)]
struct SelectVideoFilesResult {
    paths: Vec<String>,
}

#[derive(Serialize)]
struct SelectOutputDirResult {
    path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VideoMetadataResult {
    duration_seconds: Option<f64>,
    width: Option<u32>,
    height: Option<u32>,
    file_size: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GetVideoThumbnailResult {
    thumbnail_data_url: String,
}

#[derive(Serialize)]
struct StartConversionResult {
    task_ids: Vec<String>,
}

#[derive(Serialize)]
struct OkResult {
    ok: bool,
}

/// App settings (contract: camelCase in JSON). Stored in app_data_dir/settings.json.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub debug: bool,
    #[serde(default = "default_confetti_on_complete")]
    pub confetti_on_complete: bool,
    #[serde(default = "default_output_format")]
    pub default_output_format: String,
    /// "sourceDir" | "customDir" | "downloadsDir"
    #[serde(default = "default_output_mode")]
    pub default_output_mode: String,
    pub default_custom_output_dir: Option<String>,
    pub ffmpeg_path: Option<String>,
    pub gifski_path: Option<String>,
    #[serde(default)]
    pub bili_auto_cleanup_enabled: bool,
    #[serde(default = "default_bili_auto_cleanup_days")]
    pub bili_auto_cleanup_days: u32,
    #[serde(default = "default_bili_cache_location_mode")]
    pub bili_cache_location_mode: String,
    pub bili_cache_custom_path: Option<String>,
    /// "ask" | "minimize" | "quit"
    #[serde(default = "default_close_behavior")]
    pub close_behavior: String,
    /// Windows 11 Mica / Windows 10 Acrylic 毛玻璃效果；默认关闭以降低常驻内存/合成开销
    #[serde(default)]
    pub window_effect_enabled: bool,
}

fn default_bili_auto_cleanup_days() -> u32 {
    7
}
fn default_bili_cache_location_mode() -> String {
    "appData".to_string()
}
fn default_close_behavior() -> String {
    "ask".to_string()
}

fn default_language() -> String { "system".to_string() }
fn default_theme() -> String { "system".to_string() }
fn default_confetti_on_complete() -> bool { true }
fn default_output_format() -> String { "gif".to_string() }
fn default_output_mode() -> String { "sourceDir".to_string() }
fn default_loop_true() -> bool { true }

fn normalize_close_behavior(s: &str) -> String {
    match s {
        "minimize" | "quit" | "ask" => s.to_string(),
        _ => default_close_behavior(),
    }
}

fn normalize_output_mode(s: &str) -> String {
    match s {
        "sourceDir" | "customDir" | "downloadsDir" => s.to_string(),
        _ => default_output_mode(),
    }
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: default_language(),
            theme: default_theme(),
            debug: false,
            confetti_on_complete: default_confetti_on_complete(),
            default_output_format: default_output_format(),
            default_output_mode: default_output_mode(),
            default_custom_output_dir: None,
            ffmpeg_path: None,
            gifski_path: None,
            bili_auto_cleanup_enabled: false,
            bili_auto_cleanup_days: default_bili_auto_cleanup_days(),
            bili_cache_location_mode: default_bili_cache_location_mode(),
            bili_cache_custom_path: None,
            close_behavior: default_close_behavior(),
            window_effect_enabled: false,
        }
    }
}

/// Partial update payload (all optional, camelCase).
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SetAppSettingsPayload {
    pub language: Option<String>,
    pub theme: Option<String>,
    pub debug: Option<bool>,
    pub confetti_on_complete: Option<bool>,
    pub default_output_format: Option<String>,
    pub default_output_mode: Option<String>,
    pub default_custom_output_dir: Option<String>,
    pub ffmpeg_path: Option<String>,
    pub gifski_path: Option<String>,
    pub bili_auto_cleanup_enabled: Option<bool>,
    pub bili_auto_cleanup_days: Option<u32>,
    pub bili_cache_location_mode: Option<String>,
    pub bili_cache_custom_path: Option<String>,
    pub close_behavior: Option<String>,
    pub window_effect_enabled: Option<bool>,
}

// ---------- start_conversion payload ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskParamsPayload {
    in_point_seconds: f64,
    out_point_seconds: f64,
    width: u32,
    fps: u32,
    quality: u32,
    output_path: String,
    #[serde(default = "default_output_format")]
    output_format: String,
    #[serde(default = "default_loop_true", rename = "loop")]
    loop_enabled: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskPayload {
    id: String,
    source_path: String,
    params: TaskParamsPayload,
}

/// 若目标路径已存在（或已被本批次占用），自动追加 `_1`、`_2`…，避免覆盖旧动图。
fn unique_output_path(desired: &str, reserved: &mut HashSet<String>) -> String {
    let path = PathBuf::from(desired);
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output")
        .to_string();
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|e| format!(".{}", e))
        .unwrap_or_default();

    let mut candidate = path;
    let mut n = 0u32;
    loop {
        let s = candidate.to_string_lossy().into_owned();
        if !candidate.exists() && !reserved.contains(&s) {
            reserved.insert(s.clone());
            return s;
        }
        n += 1;
        if n > 9999 {
            let ts = chrono::Local::now().format("%Y%m%d_%H%M%S_%3f");
            let fallback = parent.join(format!("{}_{}{}", stem, ts, ext));
            let s = fallback.to_string_lossy().into_owned();
            reserved.insert(s.clone());
            return s;
        }
        candidate = parent.join(format!("{}_{}{}", stem, n, ext));
    }
}

// ---------- Pause state (Phase 4: pause/resume between ffmpeg and gifski) ----------

pub struct PauseState(Arc<Mutex<HashMap<String, bool>>>);

impl Default for PauseState {
    fn default() -> Self {
        Self(Arc::new(Mutex::new(HashMap::new())))
    }
}

pub struct RunningTasks(Arc<Mutex<Vec<String>>>);

impl Default for RunningTasks {
    fn default() -> Self {
        Self(Arc::new(Mutex::new(Vec::new())))
    }
}

impl RunningTasks {
    fn clone_arc(&self) -> Arc<Mutex<Vec<String>>> {
        Arc::clone(&self.0)
    }
    fn ids(&self) -> Vec<String> {
        self.0.lock().map(|v| v.clone()).unwrap_or_default()
    }
}

impl PauseState {
    fn request_pause(&self, task_id: &str) {
        if let Ok(mut m) = self.0.lock() {
            m.insert(task_id.to_string(), true);
        }
    }
    fn request_resume(&self, task_id: &str) {
        if let Ok(mut m) = self.0.lock() {
            m.insert(task_id.to_string(), false);
        }
    }
    fn request_pause_all(&self, task_ids: &[String]) {
        if let Ok(mut m) = self.0.lock() {
            for id in task_ids {
                m.insert(id.clone(), true);
            }
        }
    }
    fn request_resume_all(&self, task_ids: &[String]) {
        if let Ok(mut m) = self.0.lock() {
            for id in task_ids {
                m.insert(id.clone(), false);
            }
        }
    }
    fn is_pause_requested(&self, task_id: &str) -> bool {
        self.0.lock().map(|m| m.get(task_id).copied().unwrap_or(false)).unwrap_or(false)
    }
    fn clone_arc(&self) -> Arc<Mutex<HashMap<String, bool>>> {
        Arc::clone(&self.0)
    }
}

// ---------- Commands ----------

#[tauri::command]
fn select_video_files() -> Result<SelectVideoFilesResult, String> {
    tracing::info!("select_video_files: opening file dialog");
    let paths: Vec<String> = rfd::FileDialog::new()
        .add_filter("Video", &["mp4", "webm", "mov", "avi", "mkv", "gif"])
        .pick_files()
        .map(|v| v.into_iter().map(|p| p.to_string_lossy().into_owned()).collect())
        .unwrap_or_default();
    tracing::info!(count = paths.len(), "select_video_files: user selected files");
    Ok(SelectVideoFilesResult { paths })
}

#[tauri::command]
fn select_output_dir() -> Result<SelectOutputDirResult, String> {
    tracing::info!("select_output_dir: opening folder dialog");
    let path = rfd::FileDialog::new().pick_folder().map(|p| p.to_string_lossy().into_owned());
    tracing::info!(selected = path.is_some(), path = ?path, "select_output_dir: dialog finished");
    Ok(SelectOutputDirResult { path })
}

#[tauri::command]
fn get_downloads_dir(app: AppHandle) -> Result<SelectOutputDirResult, String> {
    let path = app
        .path()
        .download_dir()
        .map_err(|e| format!("无法解析系统下载目录: {}", e))?
        .to_string_lossy()
        .into_owned();
    Ok(SelectOutputDirResult { path: Some(path) })
}

fn resolve_ffprobe_path(app: &AppHandle) -> String {
    // 优先使用打包资源中的 ffprobe；若不存在则回退到 PATH
    if let Ok(p) = app.path().resolve("lib/ffprobe.exe", BaseDirectory::Resource) {
        if let Some(s) = p.to_str() {
            return s.to_string();
        }
    }
    "ffprobe".to_string()
}

fn resolve_ffmpeg_path(app: &AppHandle) -> String {
    // 优先使用打包资源中的 ffmpeg；若不存在则回退到 PATH
    if let Ok(p) = app.path().resolve("lib/ffmpeg.exe", BaseDirectory::Resource) {
        if let Some(s) = p.to_str() {
            return s.to_string();
        }
    }
    "ffmpeg".to_string()
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn command_no_window(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        // 防止 ffmpeg/ffprobe/gifski 执行时弹出黑色控制台窗口
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[tauri::command]
fn get_video_metadata(app: AppHandle, path: String) -> Result<VideoMetadataResult, String> {
    tracing::debug!(%path, "get_video_metadata: resolving ffprobe");
    let ffprobe_path = resolve_ffprobe_path(&app);
    tracing::debug!(%path, ffprobe = %ffprobe_path, "get_video_metadata: running ffprobe");
    let out = command_no_window(&ffprobe_path)
        .args([
            "-v",
            "error",
            "-show_entries",
            "format=duration,size",
            "-show_entries",
            "stream=width,height",
            "-select_streams",
            "v:0",
            "-of",
            "json",
            &path,
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        tracing::warn!(%path, %err, "get_video_metadata: ffprobe failed");
        return Err(err.to_string());
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let json: serde_json::Value = serde_json::from_str(&stdout).map_err(|e| e.to_string())?;
    let duration_seconds = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok());
    let file_size = json
        .get("format")
        .and_then(|f| f.get("size"))
        .and_then(|v| v.as_u64())
        .or_else(|| fs::metadata(&path).ok().map(|m| m.len()));
    let (width, height) = json
        .get("streams")
        .and_then(|s| s.as_array())
        .and_then(|a| a.first())
        .map(|s| {
            let w = s.get("width").and_then(|v| v.as_u64()).map(|u| u as u32);
            let h = s.get("height").and_then(|v| v.as_u64()).map(|u| u as u32);
            (w, h)
        })
        .unwrap_or((None, None));
    tracing::info!(%path, ?duration_seconds, ?width, ?height, ?file_size, "get_video_metadata: ok");
    Ok(VideoMetadataResult {
        duration_seconds,
        width,
        height,
        file_size,
    })
}

/// 视频中间一帧缩略图，返回 data URL；失败返回错误，由前端 fallback 到 emoji。
#[tauri::command]
fn get_video_thumbnail(app: AppHandle, path: String) -> Result<GetVideoThumbnailResult, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        tracing::warn!(%path, "get_video_thumbnail: file not found");
        return Err(format!("文件不存在: {}", path));
    }
    let ffprobe_path = resolve_ffprobe_path(&app);
    tracing::debug!(%path, ffprobe = %ffprobe_path, "get_video_thumbnail: probe duration");
    let out = command_no_window(&ffprobe_path)
        .args([
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "json",
            &path,
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).to_string();
        tracing::warn!(%path, %err, "get_video_thumbnail: ffprobe failed");
        return Err(err);
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let json: serde_json::Value = serde_json::from_str(&stdout).map_err(|e| e.to_string())?;
    let duration: f64 = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse().ok())
        .unwrap_or(0.0);
    let seek_sec = (duration / 2.0).max(0.0);

    let ffmpeg_path = resolve_ffmpeg_path(&app);
    tracing::debug!(%path, ffmpeg = %ffmpeg_path, seek_sec, "get_video_thumbnail: capture frame");
    let out = command_no_window(&ffmpeg_path)
        .args([
            "-y",
            "-ss", &format!("{}", seek_sec),
            "-i", &path,
            "-vframes", "1",
            "-f", "image2",
            "-c:v", "png",
            "pipe:1",
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).to_string();
        tracing::warn!(%path, %err, "get_video_thumbnail: ffmpeg failed");
        return Err(err);
    }
    let png_bytes = out.stdout;
    tracing::info!(%path, bytes = png_bytes.len(), "get_video_thumbnail: success");
    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Ok(GetVideoThumbnailResult {
        thumbnail_data_url: format!("data:image/png;base64,{}", b64),
    })
}

fn emit_debug_log(app: &AppHandle, debug: bool, task_id: &str, message: &str, level: &str) {
    if !debug {
        return;
    }
    let _ = app.emit("debug-log", serde_json::json!({
        "message": message,
        "level": level,
        "taskId": task_id
    }));
}

fn phase_message(phase: &str) -> &'static str {
    match phase {
        "preparing" => "准备中",
        "extracting" => "抽帧中",
        "composing" => "合成中",
        "encoding" => "编码中",
        "finalizing" => "收尾中",
        "done" => "完成",
        _ => "处理中",
    }
}

fn emit_task_progress(app: &AppHandle, task_id: &str, percent: u32, phase: &str) {
    emit_task_progress_frames(app, task_id, percent, phase, None, None);
}

fn emit_task_progress_frames(
    app: &AppHandle,
    task_id: &str,
    percent: u32,
    phase: &str,
    frame_current: Option<u64>,
    frame_total: Option<u64>,
) {
    let mut payload = serde_json::json!({
        "taskId": task_id,
        "progressPercent": percent.min(100),
        "progressMessage": phase_message(phase),
        "phase": phase
    });
    if let (Some(cur), Some(tot)) = (frame_current, frame_total) {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("frameCurrent".into(), serde_json::json!(cur));
            obj.insert("frameTotal".into(), serde_json::json!(tot));
        }
    }
    let _ = app.emit("task-progress", payload);
}

fn map_stage_percent(ratio: f64, lo: u32, hi: u32) -> u32 {
    let r = ratio.clamp(0.0, 1.0);
    lo + (((hi.saturating_sub(lo)) as f64) * r).round() as u32
}

fn parse_progress_line(line: &str) -> &str {
    line.trim().trim_end_matches('\r').trim()
}

fn parse_out_time_ms(line: &str) -> Option<u64> {
    if let Some(v) = line.strip_prefix("out_time_ms=") {
        let v = v.trim();
        if v.eq_ignore_ascii_case("N/A") {
            return None;
        }
        return v.parse().ok();
    }
    if let Some(v) = line.strip_prefix("out_time_us=") {
        let us: u64 = v.trim().parse().ok()?;
        return Some(us / 1000);
    }
    if let Some(v) = line.strip_prefix("out_time=") {
        let v = v.trim();
        if v.eq_ignore_ascii_case("N/A") {
            return None;
        }
        // HH:MM:SS.micro
        let parts: Vec<&str> = v.split(':').collect();
        if parts.len() != 3 {
            return None;
        }
        let h: f64 = parts[0].parse().ok()?;
        let m: f64 = parts[1].parse().ok()?;
        let s: f64 = parts[2].parse().ok()?;
        return Some(((h * 3600.0 + m * 60.0 + s) * 1000.0) as u64);
    }
    None
}

fn parse_frame(line: &str) -> Option<u64> {
    line.strip_prefix("frame=")?.trim().parse().ok()
}

/// 运行 ffmpeg，通过 `-progress pipe:1` 将进度映射到 [lo, hi]。
/// `fps_hint` 有值时优先用 `frame=` / 期望帧数；`min_emit_interval` 用于抑制跳动。
fn run_ffmpeg_with_progress(
    app: &AppHandle,
    task_id: &str,
    ffmpeg_path: &str,
    args: &[String],
    duration_secs: f64,
    fps_hint: Option<f64>,
    phase: &str,
    lo: u32,
    hi: u32,
    min_emit_interval: Duration,
) -> Result<(), String> {
    let total_ms = (duration_secs.max(0.01) * 1000.0) as u64;
    let expected_frames = fps_hint
        .map(|fps| (duration_secs.max(0.01) * fps.max(1.0)).ceil().max(1.0) as u64)
        .unwrap_or(0);

    let mut cmd = command_no_window(ffmpeg_path);
    cmd.arg("-nostats")
        .arg("-progress")
        .arg("pipe:1")
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "ffmpeg stdout missing".to_string())?;
    let stderr = child.stderr.take();

    let err_buf = Arc::new(Mutex::new(String::new()));
    if let Some(err) = stderr {
        let err_buf2 = err_buf.clone();
        thread::spawn(move || {
            let reader = BufReader::new(err);
            for line in reader.lines().flatten() {
                if let Ok(mut g) = err_buf2.lock() {
                    if g.len() < 8000 {
                        g.push_str(&line);
                        g.push('\n');
                    }
                }
            }
        });
    }

    let frame_pair = |cur: u64| -> (Option<u64>, Option<u64>) {
        if expected_frames > 0 {
            (Some(cur.min(expected_frames)), Some(expected_frames))
        } else {
            (None, None)
        }
    };

    emit_task_progress_frames(app, task_id, lo, phase, frame_pair(0).0, frame_pair(0).1);

    let reader = BufReader::new(stdout);
    let mut last_pct = lo;
    let mut last_emit_at = Instant::now()
        .checked_sub(min_emit_interval)
        .unwrap_or_else(Instant::now);
    let mut cur_frame: u64 = 0;
    let mut cur_ms: Option<u64> = None;

    let maybe_emit = |force: bool,
                          cur_frame: u64,
                          cur_ms: Option<u64>,
                          last_pct: &mut u32,
                          last_emit_at: &mut Instant| {
        let ratio = if expected_frames > 0 && cur_frame > 0 {
            (cur_frame as f64) / (expected_frames as f64)
        } else if let Some(ms) = cur_ms {
            (ms as f64) / (total_ms as f64)
        } else {
            return;
        };
        let pct = map_stage_percent(ratio, lo, hi).max(*last_pct);
        let due = force
            || pct > *last_pct
                && (min_emit_interval.is_zero()
                    || last_emit_at.elapsed() >= min_emit_interval
                    || pct >= hi);
        if !due {
            return;
        }
        if pct == *last_pct && !force {
            return;
        }
        *last_pct = pct;
        *last_emit_at = Instant::now();
        let (fc, ft) = frame_pair(cur_frame);
        emit_task_progress_frames(app, task_id, pct, phase, fc, ft);
    };

    for line in reader.lines().flatten() {
        let line = parse_progress_line(&line);
        if let Some(f) = parse_frame(line) {
            cur_frame = f;
        }
        if let Some(ms) = parse_out_time_ms(line) {
            cur_ms = Some(ms);
        }
        if line == "progress=continue" {
            maybe_emit(false, cur_frame, cur_ms, &mut last_pct, &mut last_emit_at);
        } else if line == "progress=end" {
            maybe_emit(true, cur_frame, cur_ms, &mut last_pct, &mut last_emit_at);
        }
    }

    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() {
        let err = err_buf.lock().map(|g| g.clone()).unwrap_or_default();
        return Err(if err.is_empty() {
            format!("ffmpeg exited with {:?}", status.code())
        } else {
            err
        });
    }
    let (fc, ft) = frame_pair(if expected_frames > 0 {
        expected_frames
    } else {
        cur_frame
    });
    emit_task_progress_frames(app, task_id, hi, phase, fc, ft);
    Ok(())
}

/// gifski 无细进度：等待期间在 [lo, hi] 缓慢爬升
fn run_gifski_with_crawl(
    app: &AppHandle,
    task_id: &str,
    gifski_path: &str,
    args: &[String],
    phase: &str,
    lo: u32,
    hi: u32,
) -> Result<(), String> {
    emit_task_progress(app, task_id, lo, phase);
    let stop = Arc::new(AtomicBool::new(false));
    let stop2 = stop.clone();
    let app2 = app.clone();
    let tid = task_id.to_string();
    let phase_s = phase.to_string();
    let crawler = thread::spawn(move || {
        let mut pct = lo;
        while !stop2.load(Ordering::Relaxed) && pct < hi {
            thread::sleep(Duration::from_millis(400));
            if stop2.load(Ordering::Relaxed) {
                break;
            }
            pct = (pct + 1).min(hi);
            emit_task_progress(&app2, &tid, pct, &phase_s);
        }
    });

    let output = command_no_window(gifski_path).args(args).output();
    stop.store(true, Ordering::Relaxed);
    let _ = crawler.join();

    match output {
        Err(e) => Err(e.to_string()),
        Ok(o) if !o.status.success() => {
            let err = String::from_utf8_lossy(&o.stderr).to_string();
            Err(if err.is_empty() {
                format!("gifski exited with {:?}", o.status.code())
            } else {
                err
            })
        }
        Ok(_) => {
            emit_task_progress(app, task_id, hi, phase);
            Ok(())
        }
    }
}

fn run_conversion(
    app: AppHandle,
    task_id: String,
    source_path: String,
    params: TaskParamsPayload,
    pause_arc: Arc<Mutex<HashMap<String, bool>>>,
    running_arc: Arc<Mutex<Vec<String>>>,
    debug: bool,
    ffmpeg_path: String,
    gifski_path: String,
) {
    // 记录任务进入运行集合，供“全部暂停/恢复”批量操作使用
    if let Ok(mut v) = running_arc.lock() {
        v.push(task_id.clone());
    }

    let remove_from_running = || {
        if let Ok(mut v) = running_arc.lock() {
            v.retain(|id| id != &task_id);
        }
    };

    let out_path = params.output_path.clone();
    let is_webp = params.output_format.eq_ignore_ascii_case("webp");
    let duration_secs = (params.out_point_seconds - params.in_point_seconds).max(0.01);
    // 偶数宽 + scale=W:-2，避免奇数尺度触发编码器失败
    let scale_w = (params.width.max(2) / 2) * 2;

    tracing::info!(
        %task_id,
        %source_path,
        in_point = params.in_point_seconds,
        out_point = params.out_point_seconds,
        width = scale_w,
        fps = params.fps,
        quality = params.quality,
        output_format = %params.output_format,
        loop_enabled = params.loop_enabled,
        %out_path,
        "run_conversion: start"
    );

    // 立刻离开前端「等待中/排队中」
    emit_task_progress(&app, &task_id, 1, "preparing");

    // ---------- WebP: 单程 libwebp_anim（运行中无暂停间隙）----------
    if is_webp {
        emit_debug_log(&app, debug, &task_id, "start: ffmpeg libwebp_anim", "info");
        let vf = format!(
            "fps={},scale={}:-2:flags=lanczos",
            params.fps, scale_w
        );
        let loop_arg = if params.loop_enabled { "0" } else { "1" };
        let quality = params.quality.min(100).to_string();
        let args = vec![
            "-y".into(),
            "-ss".into(),
            params.in_point_seconds.to_string(),
            "-to".into(),
            params.out_point_seconds.to_string(),
            "-i".into(),
            source_path.clone(),
            "-vf".into(),
            vf,
            "-c:v".into(),
            "libwebp_anim".into(),
            "-quality".into(),
            quality,
            "-loop".into(),
            loop_arg.into(),
            "-an".into(),
            out_path.clone(),
        ];
        if let Err(e) = run_ffmpeg_with_progress(
            &app,
            &task_id,
            &ffmpeg_path,
            &args,
            duration_secs,
            Some(params.fps.max(1) as f64),
            "encoding",
            5,
            95,
            // libwebp_anim 进度偶发跳变，加大刷新间隔减轻跳动
            Duration::from_millis(500),
        ) {
            tracing::error!(%task_id, %e, "run_conversion: webp ffmpeg failed");
            emit_debug_log(&app, debug, &task_id, &format!("webp ffmpeg error: {}", e), "error");
            let _ = app.emit(
                "task-failed",
                serde_json::json!({ "taskId": task_id, "errorLog": e }),
            );
            remove_from_running();
            return;
        }
        emit_task_progress(&app, &task_id, 98, "finalizing");
        remove_from_running();
        tracing::info!(%task_id, %out_path, "run_conversion: webp completed");
        emit_debug_log(&app, debug, &task_id, &format!("completed: {}", out_path), "info");
        emit_task_progress(&app, &task_id, 100, "done");
        let _ = app.emit(
            "task-completed",
            serde_json::json!({ "taskId": task_id, "resultPath": out_path }),
        );
        return;
    }

    // ---------- GIF: ffmpeg 抽帧 + gifski ----------
    let frames_dir = std::env::temp_dir().join(format!("giflow_{}", uuid::Uuid::new_v4()));
    let _ = std::fs::create_dir_all(&frames_dir);
    let frames_pattern = frames_dir.join("frame%04d.png");

    emit_debug_log(&app, debug, &task_id, "start: ffmpeg extract frames", "info");
    // 与 ref/giflow-ffmpeg-gifski/scripts/video_to_sequence.bat 一致：
    // fps -> scale -> split -> palettegen -> paletteuse
    let vf = format!(
        "fps={},scale={}:-2:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
        params.fps, scale_w
    );
    tracing::debug!(%task_id, frames_dir = %frames_dir.display(), %vf, "run_conversion: ffmpeg args prepared");
    let extract_args = vec![
        "-y".into(),
        "-ss".into(),
        params.in_point_seconds.to_string(),
        "-to".into(),
        params.out_point_seconds.to_string(),
        "-i".into(),
        source_path.clone(),
        "-vf".into(),
        vf,
        frames_pattern.to_str().unwrap_or("frame%04d.png").to_string(),
    ];
    if let Err(e) = run_ffmpeg_with_progress(
        &app,
        &task_id,
        &ffmpeg_path,
        &extract_args,
        duration_secs,
        None,
        "extracting",
        5,
        55,
        Duration::from_millis(150),
    ) {
        tracing::error!(%task_id, %e, "run_conversion: ffmpeg failed");
        emit_debug_log(&app, debug, &task_id, &format!("ffmpeg error: {}", e), "error");
        let _ = app.emit(
            "task-failed",
            serde_json::json!({ "taskId": task_id, "errorLog": e }),
        );
        let _ = std::fs::remove_dir_all(&frames_dir);
        remove_from_running();
        return;
    }
    emit_debug_log(&app, debug, &task_id, "ffmpeg done, starting gifski", "info");

    // 暂停点位于“抽帧完成 -> gifski 合成开始”之间，避免中间状态难恢复
    loop {
        let paused = pause_arc
            .lock()
            .map(|m| m.get(&task_id).copied().unwrap_or(false))
            .unwrap_or(false);
        if paused {
            tracing::info!(%task_id, "run_conversion: paused");
            let _ = app.emit("task-paused", serde_json::json!({ "taskId": task_id }));
            while pause_arc
                .lock()
                .map(|m| m.get(&task_id).copied().unwrap_or(false))
                .unwrap_or(false)
            {
                thread::sleep(Duration::from_millis(200));
            }
            tracing::info!(%task_id, "run_conversion: resumed");
            let _ = app.emit("task-resumed", serde_json::json!({ "taskId": task_id }));
        } else {
            break;
        }
    }

    let mut frame_paths: Vec<_> = std::fs::read_dir(&frames_dir)
        .map(|d| {
            d.filter_map(Result::ok)
                .filter(|e| e.path().extension().map_or(false, |ext| ext == "png"))
                .map(|e| e.path())
                .collect()
        })
        .unwrap_or_default();
    frame_paths.sort();
    if frame_paths.is_empty() {
        tracing::warn!(%task_id, frames_dir = %frames_dir.display(), "run_conversion: no frames generated");
    } else {
        tracing::debug!(%task_id, frame_count = frame_paths.len(), "run_conversion: frames generated");
    }
    // gifski --repeat: -1 = none, 0 = forever
    let repeat = if params.loop_enabled { "0" } else { "-1" };
    let mut gifski_args = vec![
        "-o".to_string(),
        out_path.clone(),
        "-r".to_string(),
        params.fps.to_string(),
        "-Q".to_string(),
        params.quality.to_string(),
        "--repeat".to_string(),
        repeat.to_string(),
    ];
    for p in &frame_paths {
        if let Some(s) = p.to_str() {
            gifski_args.push(s.to_string());
        }
    }

    tracing::debug!(%task_id, gifski = %gifski_path, arg_count = gifski_args.len(), "run_conversion: running gifski");
    if let Err(e) = run_gifski_with_crawl(
        &app,
        &task_id,
        &gifski_path,
        &gifski_args,
        "composing",
        55,
        90,
    ) {
        tracing::error!(%task_id, error = %e, "run_conversion: gifski failed");
        let _ = std::fs::remove_dir_all(&frames_dir);
        let _ = app.emit(
            "task-failed",
            serde_json::json!({ "taskId": task_id, "errorLog": e }),
        );
        remove_from_running();
        return;
    }

    // 无论成功失败都尝试清理临时帧目录，避免磁盘堆积
    if let Err(e) = std::fs::remove_dir_all(&frames_dir) {
        tracing::warn!(%task_id, error = %e, frames_dir = %frames_dir.display(), "run_conversion: failed to cleanup temp frames");
    }

    emit_task_progress(&app, &task_id, 98, "finalizing");
    remove_from_running();
    tracing::info!(%task_id, %out_path, "run_conversion: completed");
    emit_debug_log(&app, debug, &task_id, &format!("completed: {}", out_path), "info");
    emit_task_progress(&app, &task_id, 100, "done");
    let _ = app.emit(
        "task-completed",
        serde_json::json!({
            "taskId": task_id,
            "resultPath": out_path
        }),
    );
}

#[tauri::command]
fn start_conversion(
    app: AppHandle,
    tasks: Vec<TaskPayload>,
    pause_state: State<PauseState>,
    running_state: State<RunningTasks>,
) -> Result<StartConversionResult, String> {
    let task_ids: Vec<String> = tasks.iter().map(|t| t.id.clone()).collect();
    tracing::info!(task_count = task_ids.len(), ?task_ids, "start_conversion: spawning tasks");
    let pause_arc = pause_state.clone_arc();
    let running_arc = running_state.clone_arc();
    // 工具路径来源优先级：
    // 1) 用户设置路径（非空）
    // 2) 打包资源路径（lib/*.exe）
    // 3) PATH 中的可执行程序名
    let settings = read_app_settings(&app);
    let is_debug = settings.debug;
    let bundled_ffmpeg = app
        .path()
        .resolve("lib/ffmpeg.exe", BaseDirectory::Resource)
        .ok()
        .and_then(|p| p.to_str().map(String::from));
    let bundled_gifski = app
        .path()
        .resolve("lib/gifski.exe", BaseDirectory::Resource)
        .ok()
        .and_then(|p| p.to_str().map(String::from));
    let ffmpeg_path = settings
        .ffmpeg_path
        .filter(|s| !s.is_empty())
        .or(bundled_ffmpeg)
        .unwrap_or_else(|| "ffmpeg".to_string());
    let gifski_path = settings
        .gifski_path
        .filter(|s| !s.is_empty())
        .or(bundled_gifski)
        .unwrap_or_else(|| "gifski".to_string());
    tracing::info!(
        task_count = task_ids.len(),
        ffmpeg = %ffmpeg_path,
        gifski = %gifski_path,
        debug_mode = is_debug,
        "start_conversion: resolved tool paths"
    );

    let mut reserved_outputs = HashSet::new();
    for t in tasks {
        let app = app.clone();
        let task_id = t.id.clone();
        let source_path = t.source_path.clone();
        let mut params = t.params;
        let original_out = params.output_path.clone();
        params.output_path = unique_output_path(&params.output_path, &mut reserved_outputs);
        if params.output_path != original_out {
            tracing::info!(
                %task_id,
                from = %original_out,
                to = %params.output_path,
                "start_conversion: output path adjusted to avoid overwrite"
            );
        }
        let pause_arc = Arc::clone(&pause_arc);
        let running_arc = Arc::clone(&running_arc);
        let ffmpeg_path = ffmpeg_path.clone();
        let gifski_path = gifski_path.clone();
        std::thread::spawn(move || {
            // 单任务线程模型：每个任务独立执行，状态通过事件回传前端
            run_conversion(
                app,
                task_id,
                source_path,
                params,
                pause_arc,
                running_arc,
                is_debug,
                ffmpeg_path,
                gifski_path,
            );
        });
    }

    Ok(StartConversionResult { task_ids })
}

#[tauri::command]
fn pause_task(pause_state: State<PauseState>, task_id: String) -> Result<OkResult, String> {
    tracing::info!(%task_id, "pause_task: requested");
    pause_state.request_pause(&task_id);
    Ok(OkResult { ok: true })
}

#[tauri::command]
fn resume_task(pause_state: State<PauseState>, task_id: String) -> Result<OkResult, String> {
    tracing::info!(%task_id, "resume_task: requested");
    pause_state.request_resume(&task_id);
    Ok(OkResult { ok: true })
}

#[tauri::command]
fn pause_all_tasks(
    pause_state: State<PauseState>,
    running_state: State<RunningTasks>,
) -> Result<OkResult, String> {
    let ids = running_state.ids();
    tracing::info!(task_count = ids.len(), ?ids, "pause_all_tasks: requested");
    pause_state.request_pause_all(&ids);
    Ok(OkResult { ok: true })
}

#[tauri::command]
fn resume_all_tasks(
    pause_state: State<PauseState>,
    running_state: State<RunningTasks>,
) -> Result<OkResult, String> {
    let ids = running_state.ids();
    tracing::info!(task_count = ids.len(), ?ids, "resume_all_tasks: requested");
    pause_state.request_resume_all(&ids);
    Ok(OkResult { ok: true })
}

/// 借鉴自 BiliTools：应用系统级窗口效果 — Windows 11 用 Mica，Windows 10 用 Acrylic（毛玻璃）。
/// 返回 transparent：为 true 时前端将 html 背景设为 transparent，不铺不透明层，毛玻璃才能透出。
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ApplyWindowEffectResult {
    transparent: bool,
}

#[tauri::command]
fn apply_window_effect(app: AppHandle) -> Result<ApplyWindowEffectResult, String> {
    if !read_app_settings(&app).window_effect_enabled {
        tracing::info!("apply_window_effect: disabled by settings, skipping");
        return Ok(ApplyWindowEffectResult { transparent: false });
    }
    #[cfg(target_os = "windows")]
    {
        let window = app
            .get_webview_window("main")
            .ok_or_else(|| "main window not found".to_string())?;
        let effect = match tauri_plugin_os::platform() {
            "windows" => {
                use tauri::utils::WindowEffect;
                let patch = match tauri_plugin_os::version() {
                    tauri_plugin_os::Version::Semantic(_, _, p) => p,
                    _ => 0,
                };
                tracing::debug!(windows_build = patch, "apply_window_effect: probing windows effect");
                // Windows 11: Mica；Windows 10 旧版: Acrylic；其余: 不启用
                if patch >= 22000 {
                    Some(WindowEffect::Mica)
                } else if !(18362..=22000).contains(&patch) {
                    Some(WindowEffect::Acrylic)
                } else {
                    None
                }
            }
            _ => None,
        };
        if let Some(v) = effect {
            tracing::info!(effect = ?v, "apply_window_effect: enabling");
            window
                .set_background_color(Some(Color(0, 0, 0, 0)))
                .map_err(|e| e.to_string())?;
            window
                .set_effects(WindowEffectsConfig {
                    effects: vec![v],
                    ..Default::default()
                })
                .map_err(|e| e.to_string())?;
            return Ok(ApplyWindowEffectResult { transparent: true });
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = app;
    tracing::info!("apply_window_effect: no effect applied");
    Ok(ApplyWindowEffectResult { transparent: false })
}

#[tauri::command]
fn open_path(path: String, _kind: String) -> Result<OkResult, String> {
    tracing::info!(%path, "open_path: requested");
    opener::open(path).map_err(|e| e.to_string())?;
    Ok(OkResult { ok: true })
}

#[tauri::command]
fn copy_to_clipboard(text: String) -> Result<OkResult, String> {
    tracing::debug!(len = text.len(), "copy_to_clipboard: requested");
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    clipboard.set_text(text).map_err(|e| e.to_string())?;
    Ok(OkResult { ok: true })
}

/// 将图片文件（GIF/PNG 等）复制到剪贴板，粘贴时得到图片本身。
#[tauri::command]
fn copy_image_to_clipboard(path: String) -> Result<OkResult, String> {
    use std::borrow::Cow;
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        tracing::warn!(%path, "copy_image_to_clipboard: file not found");
        return Err(format!("文件不存在: {}", path));
    }
    let img = image::ImageReader::open(&path_buf)
        .map_err(|e| e.to_string())?
        .decode()
        .map_err(|e| e.to_string())?;
    let rgba = img.to_rgba8();
    let width = rgba.width() as usize;
    let height = rgba.height() as usize;
    let bytes = rgba.into_raw();
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    clipboard
        .set_image(arboard::ImageData {
            width,
            height,
            bytes: Cow::Owned(bytes),
        })
        .map_err(|e| e.to_string())?;
    tracing::info!(%path, width, height, "copy_image_to_clipboard: success");
    Ok(OkResult { ok: true })
}

const SETTINGS_FILENAME: &str = "settings.json";
const TASKS_FILENAME: &str = "tasks.json";

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    // app_data_dir 可能不存在，首次启动时主动创建
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(SETTINGS_FILENAME))
}

fn read_app_settings(app: &AppHandle) -> AppSettings {
    // 读取失败/JSON 无效一律回退默认值，保证应用可启动
    let path = match settings_path(app) {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!(error = %e, "read_app_settings: failed to resolve settings path, using defaults");
            return AppSettings::default();
        }
    };
    if !path.exists() {
        tracing::debug!(path = %path.display(), "read_app_settings: settings file missing, using defaults");
        return AppSettings::default();
    }
    let s = match fs::read_to_string(&path) {
        Ok(x) => x,
        Err(e) => {
            tracing::warn!(path = %path.display(), error = %e, "read_app_settings: failed to read settings, using defaults");
            return AppSettings::default();
        }
    };
    match serde_json::from_str(&s) {
        Ok(v) => {
            tracing::debug!(path = %path.display(), "read_app_settings: loaded");
            v
        }
        Err(e) => {
            tracing::warn!(path = %path.display(), error = %e, "read_app_settings: invalid json, using defaults");
            AppSettings::default()
        }
    }
}

/// 返回给前端的设置，含 debugMode = cli_debug || settings.debug
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GetAppSettingsResult {
    language: String,
    theme: String,
    debug: bool,
    debug_mode: bool,
    confetti_on_complete: bool,
    default_output_format: String,
    default_output_mode: String,
    default_custom_output_dir: Option<String>,
    ffmpeg_path: Option<String>,
    gifski_path: Option<String>,
    bili_auto_cleanup_enabled: bool,
    bili_auto_cleanup_days: u32,
    bili_cache_location_mode: String,
    bili_cache_custom_path: Option<String>,
    close_behavior: String,
    window_effect_enabled: bool,
}

#[tauri::command]
fn get_app_settings(app: AppHandle, cli_debug: State<CliDebugState>) -> Result<GetAppSettingsResult, String> {
    let s = read_app_settings(&app);
    tracing::info!(
        language = %s.language,
        theme = %s.theme,
        debug = s.debug,
        cli_debug = cli_debug.cli_debug,
        default_output_format = %s.default_output_format,
        "get_app_settings: returning settings"
    );
    Ok(GetAppSettingsResult {
        language: s.language,
        theme: s.theme,
        debug: s.debug,
        debug_mode: cli_debug.cli_debug || s.debug,
        confetti_on_complete: s.confetti_on_complete,
        default_output_format: s.default_output_format,
        default_output_mode: normalize_output_mode(&s.default_output_mode),
        default_custom_output_dir: s.default_custom_output_dir,
        ffmpeg_path: s.ffmpeg_path,
        gifski_path: s.gifski_path,
        bili_auto_cleanup_enabled: s.bili_auto_cleanup_enabled,
        bili_auto_cleanup_days: s.bili_auto_cleanup_days,
        bili_cache_location_mode: s.bili_cache_location_mode,
        bili_cache_custom_path: s.bili_cache_custom_path,
        close_behavior: normalize_close_behavior(&s.close_behavior),
        window_effect_enabled: s.window_effect_enabled,
    })
}

#[tauri::command]
fn set_app_settings(app: AppHandle, payload: SetAppSettingsPayload) -> Result<OkResult, String> {
    let path = settings_path(&app)?;
    // 局部更新语义：payload 只覆盖传入字段，未传字段保留旧值
    let current: AppSettings = if path.exists() {
        let s = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        serde_json::from_str(&s).unwrap_or_else(|_| AppSettings::default())
    } else {
        AppSettings::default()
    };
    let merged = AppSettings {
        language: payload.language.unwrap_or(current.language),
        theme: payload.theme.unwrap_or(current.theme),
        debug: payload.debug.unwrap_or(current.debug),
        confetti_on_complete: payload.confetti_on_complete.unwrap_or(current.confetti_on_complete),
        default_output_format: payload
            .default_output_format
            .unwrap_or(current.default_output_format),
        default_output_mode: payload
            .default_output_mode
            .map(|s| normalize_output_mode(&s))
            .unwrap_or_else(|| normalize_output_mode(&current.default_output_mode)),
        default_custom_output_dir: match payload.default_custom_output_dir {
            Some(s) if s.is_empty() => None,
            Some(s) => Some(s),
            None => current.default_custom_output_dir,
        },
        ffmpeg_path: payload.ffmpeg_path.or(current.ffmpeg_path),
        gifski_path: payload.gifski_path.or(current.gifski_path),
        bili_auto_cleanup_enabled: payload
            .bili_auto_cleanup_enabled
            .unwrap_or(current.bili_auto_cleanup_enabled),
        bili_auto_cleanup_days: {
            let d = payload
                .bili_auto_cleanup_days
                .unwrap_or(current.bili_auto_cleanup_days);
            match d {
                1 | 3 | 5 | 7 | 14 | 30 => d,
                _ => current.bili_auto_cleanup_days,
            }
        },
        // 换根须走 bili_cache_set_location；此处仅同步展示字段，不单独处理迁移
        bili_cache_location_mode: payload
            .bili_cache_location_mode
            .unwrap_or(current.bili_cache_location_mode),
        bili_cache_custom_path: match payload.bili_cache_custom_path {
            Some(s) if s.is_empty() => None,
            Some(s) => Some(s),
            None => current.bili_cache_custom_path,
        },
        close_behavior: payload
            .close_behavior
            .map(|s| normalize_close_behavior(&s))
            .unwrap_or_else(|| normalize_close_behavior(&current.close_behavior)),
        window_effect_enabled: payload
            .window_effect_enabled
            .unwrap_or(current.window_effect_enabled),
    };
    tracing::info!(
        path = %path.display(),
        language = %merged.language,
        theme = %merged.theme,
        debug = merged.debug,
        has_ffmpeg = merged.ffmpeg_path.as_ref().map(|s| !s.is_empty()).unwrap_or(false),
        has_gifski = merged.gifski_path.as_ref().map(|s| !s.is_empty()).unwrap_or(false),
        "set_app_settings: writing settings"
    );
    let json = serde_json::to_string_pretty(&merged).map_err(|e| e.to_string())?;
    let mut f = fs::File::create(&path).map_err(|e| e.to_string())?;
    f.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(OkResult { ok: true })
}

fn tasks_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    // 与 settings 共用 app_data_dir，便于整体迁移/清理
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(TASKS_FILENAME))
}

#[tauri::command]
fn get_persisted_tasks(app: AppHandle) -> Result<String, String> {
    let path = tasks_path(&app)?;
    if !path.exists() {
        tracing::debug!(path = %path.display(), "get_persisted_tasks: not found, returning empty");
        return Ok("[]".to_string());
    }
    let s = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    tracing::debug!(path = %path.display(), bytes = s.len(), "get_persisted_tasks: loaded");
    Ok(s)
}

#[tauri::command]
fn set_persisted_tasks(app: AppHandle, json: String) -> Result<OkResult, String> {
    let path = tasks_path(&app)?;
    tracing::debug!(path = %path.display(), bytes = json.len(), "set_persisted_tasks: writing");
    let mut f = fs::File::create(&path).map_err(|e| e.to_string())?;
    f.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(OkResult { ok: true })
}

/// 前端日志写入 logs/YYYY-MM-DD_gui.log，行内时间戳 YYYY-MM-DD HH:MM:SS.mmm
#[tauri::command]
fn append_frontend_log(level: String, message: String) -> Result<(), String> {
    let dir = logs_dir();
    let _ = fs::create_dir_all(&dir);
    let today = today_yyyy_mm_dd();
    let path = dir.join(format!("{}-gui.log", today));
    let now = chrono_timestamp();
    let line = format!("{} [{}] {}\n", now, level.to_uppercase(), message);
    let mut f = fs::OpenOptions::new().create(true).append(true).open(&path).map_err(|e| e.to_string())?;
    f.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
    tracing::debug!(level = %level, bytes = message.len(), path = %path.display(), "append_frontend_log: wrote");
    Ok(())
}

fn chrono_timestamp() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string()
}

#[tauri::command]
fn open_logs_dir() -> Result<(), String> {
    let dir = logs_dir();
    let _ = fs::create_dir_all(&dir);
    tracing::info!(path = %dir.display(), "open_logs_dir: opening");
    opener::open(&dir).map_err(|e| e.to_string())?;
    Ok(())
}

/// Show + focus the main window. Used by tray click/menu, single-instance
/// forwarding, deep-link activation and `--show`.
pub fn show_main_window_impl(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("window-visibility", serde_json::json!({ "visible": true }));
    }
}

/// Hide the main window without destroying the WebView (tray stays resident).
pub fn hide_main_window_impl(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
        let _ = w.emit("window-visibility", serde_json::json!({ "visible": false }));
    }
}

/// "Minimize to tray": hide the window, keep the process (and tray) alive.
#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<OkResult, String> {
    tracing::info!("hide_main_window: hiding main window, tray stays resident");
    hide_main_window_impl(&app);
    Ok(OkResult { ok: true })
}

#[tauri::command]
fn show_main_window(app: AppHandle) -> Result<OkResult, String> {
    show_main_window_impl(&app);
    Ok(OkResult { ok: true })
}

/// Full quit: exit the process (tray is removed automatically on exit).
#[tauri::command]
fn quit_app_fully(app: AppHandle) -> Result<OkResult, String> {
    tracing::info!("quit_app_fully: exiting process");
    app.exit(0);
    Ok(OkResult { ok: true })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(cli_debug: bool) {
    let _guard = init_tracing(cli_debug);
    tracing::info!(cli_debug, "app runtime starting");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // deep-link feature 已在回调前调用 handle_cli_arguments → on_open_url；
            // 此处勿再 spawn_handle，否则同一 giflow:// 会提交两次任务。
            tracing::info!(?argv, "single-instance: second launch");
            if argv.iter().any(|a| a == "--quit") {
                tracing::info!("single-instance: --quit → exit");
                app.exit(0);
                return;
            }
            // --show / deep-link / bare second launch → WebView 常驻，直接显示，无需冷启动
            show_main_window_impl(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .args(["--start-hidden"])
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(CliDebugState { cli_debug })
        .manage(PauseState::default())
        .manage(RunningTasks::default())
        .setup(|app| {
            let argv: Vec<String> = std::env::args().collect();
            if argv.iter().any(|a| a == "--quit") {
                tracing::info!("cold start with --quit → exit immediately");
                app.handle().exit(0);
                return Ok(());
            }
            let start_hidden = argv.iter().any(|a| a == "--start-hidden");

            // 窗口改为代码创建（不再走 tauri.conf.json 静态声明），
            // 以便按 --start-hidden 决定初始可见性，避免"先显示再隐藏"的闪烁；
            // transparent 按设置里的毛玻璃开关决定，默认关闭以降低合成开销。
            let window_effect_enabled = read_app_settings(&app.handle()).window_effect_enabled;
            tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Giflow")
            .inner_size(1066.0, 740.0)
            .min_inner_size(1066.0, 740.0)
            .decorations(false)
            .transparent(window_effect_enabled)
            .visible(!start_hidden)
            .build()?;

            // giflow:// 协议：注册表指向当前 exe（幂等，绿色便携版每次启动刷新）。
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(e) = app.deep_link().register_all() {
                    tracing::warn!(error = %e, "deep-link register_all failed");
                }
            }

            // 托盘：合并自原 giflow-helper，现在与主 WebView 同进程常驻。
            if let Err(e) = tray::setup(&app.handle()) {
                tracing::warn!(error = %e, "tray setup failed");
            }

            bili::auth::spawn_startup_validate(app.handle().clone());
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                match bili::cache::run_auto_cleanup(&handle) {
                    Ok(keys) => {
                        if !keys.is_empty() {
                            bili::download::mark_cleared_for_keys(&keys);
                            tracing::info!(count = keys.len(), "bili auto cleanup finished");
                        }
                    }
                    Err(e) => tracing::warn!(error = %e, "bili auto cleanup failed"),
                }
            });

            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        bili::scheme::spawn_handle(handle.clone(), url.to_string());
                    }
                });
                // 冷启动：优先 deep-link 插件；若无结果再扫 argv（避免与 get_current 重复）
                let mut handled = false;
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    if !urls.is_empty() {
                        handled = true;
                        for url in urls {
                            bili::scheme::spawn_handle(app.handle().clone(), url.to_string());
                        }
                    }
                }
                if !handled {
                    for url in bili::scheme::extract_giflow_urls(&argv) {
                        bili::scheme::spawn_handle(app.handle().clone(), url);
                    }
                }
            }

            if argv.iter().any(|a| a == "--show") {
                show_main_window_impl(app.handle());
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    // Frontend decides ask / minimize / quit via close-requested.
                    api.prevent_close();
                    let _ = window.emit("close-requested", ());
                }
                WindowEvent::DragDrop(drag_event) => {
                    match drag_event {
                        tauri::DragDropEvent::Enter { .. } => {
                            tracing::debug!("window drag-drop: enter");
                            let _ = window.emit("drag-over-window", true);
                        }
                        tauri::DragDropEvent::Leave => {
                            tracing::debug!("window drag-drop: leave");
                            let _ = window.emit("drag-over-window", false);
                        }
                        tauri::DragDropEvent::Drop { ref paths, .. } => {
                            let _ = window.emit("drag-over-window", false);
                            // 仅发送可转换为 UTF-8 的路径，避免前端 JSON 序列化失败
                            let paths_str: Vec<String> = paths
                                .iter()
                                .filter_map(|p| p.to_str().map(String::from))
                                .collect();
                            tracing::info!(count = paths_str.len(), ?paths_str, "window drag-drop: drop");
                            if !paths_str.is_empty() {
                                let _ = window.emit("files-dropped", &paths_str);
                            }
                        }
                        _ => {}
                    }
                }
                _ => {}
            }
        })
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            apply_window_effect,
            select_video_files,
            select_output_dir,
            get_downloads_dir,
            get_video_metadata,
            get_video_thumbnail,
            start_conversion,
            pause_task,
            resume_task,
            pause_all_tasks,
            resume_all_tasks,
            open_path,
            copy_to_clipboard,
            copy_image_to_clipboard,
            get_app_settings,
            set_app_settings,
            append_frontend_log,
            open_logs_dir,
            get_persisted_tasks,
            set_persisted_tasks,
            hide_main_window,
            show_main_window,
            quit_app_fully,
            bili::commands::bili_auth_status,
            bili::commands::bili_auth_start_qr,
            bili::commands::bili_auth_poll_qr,
            bili::commands::bili_auth_logout,
            bili::commands::bili_resolve,
            bili::commands::bili_list_qualities,
            bili::commands::bili_download_submit,
            bili::commands::bili_download_continue_guest,
            bili::commands::bili_download_resume_after_login,
            bili::commands::bili_download_pause,
            bili::commands::bili_download_resume,
            bili::commands::bili_download_cancel,
            bili::commands::bili_download_remove,
            bili::commands::bili_download_redownload,
            bili::commands::bili_download_list,
            bili::commands::bili_download_open_convert,
            bili::commands::bili_download_accept_downgrade,
            bili::commands::bili_cache_preview_delete,
            bili::commands::bili_cache_confirm_delete,
            bili::commands::bili_cache_set_location,
            bili::commands::bili_cache_resolve_root,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod unique_output_path_tests {
    use super::unique_output_path;
    use std::collections::HashSet;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn keeps_path_when_available() {
        let dir = std::env::temp_dir().join(format!("giflow_unique_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let desired = dir.join("clip.gif");
        let mut reserved = HashSet::new();
        let out = unique_output_path(desired.to_str().unwrap(), &mut reserved);
        assert_eq!(PathBuf::from(&out), desired);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn appends_numeric_suffix_when_exists() {
        let dir = std::env::temp_dir().join(format!("giflow_unique_exist_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let desired = dir.join("clip.gif");
        fs::write(&desired, b"old").unwrap();
        let mut reserved = HashSet::new();
        let out = unique_output_path(desired.to_str().unwrap(), &mut reserved);
        assert_eq!(PathBuf::from(&out), dir.join("clip_1.gif"));
        let out2 = unique_output_path(desired.to_str().unwrap(), &mut reserved);
        assert_eq!(PathBuf::from(&out2), dir.join("clip_2.gif"));
        let _ = fs::remove_dir_all(&dir);
    }
}
