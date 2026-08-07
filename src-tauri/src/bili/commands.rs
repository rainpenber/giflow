//! B 站相关 Tauri 命令

use serde::Deserialize;
use serde_json::Value;
use tauri::AppHandle;

use super::api;
use super::auth;
use super::cache;
use super::download;
use super::{BiliAuthStatus, CacheDeletePreview, CacheLocationMode};

#[tauri::command]
pub async fn bili_auth_status(app: AppHandle, refresh: Option<bool>) -> Result<BiliAuthStatus, String> {
    if refresh.unwrap_or(false) {
        let session = auth::validate_session(&app, true).await?;
        return Ok(session.to_status());
    }
    Ok(auth::load_session(&app).to_status())
}

#[tauri::command]
pub async fn bili_auth_start_qr() -> Result<Value, String> {
    let (qrcode_key, qrcode_data_url) = auth::start_qr().await?;
    Ok(serde_json::json!({
        "qrcodeKey": qrcode_key,
        "qrcodeDataUrl": qrcode_data_url,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QrPollPayload {
    pub qrcode_key: String,
}

#[tauri::command]
pub async fn bili_auth_poll_qr(
    app: AppHandle,
    payload: QrPollPayload,
) -> Result<Value, String> {
    auth::poll_qr(&app, &payload.qrcode_key).await
}

#[tauri::command]
pub async fn bili_auth_logout(app: AppHandle) -> Result<Value, String> {
    auth::logout(&app).await?;
    Ok(serde_json::json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvePayload {
    pub input: String,
}

#[tauri::command]
pub async fn bili_resolve(app: AppHandle, payload: ResolvePayload) -> Result<Value, String> {
    api::resolve(&app, &payload.input).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListQualitiesPayload {
    pub bvid: String,
    pub cid: String,
}

#[tauri::command]
pub async fn bili_list_qualities(
    app: AppHandle,
    payload: ListQualitiesPayload,
) -> Result<Value, String> {
    api::list_qualities(&app, &payload.bvid, &payload.cid).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadSubmitPayload {
    pub input: Option<String>,
    pub bvid: Option<String>,
    pub page: Option<u32>,
    pub qn: u32,
    pub in_point_seconds: Option<f64>,
    pub out_point_seconds: Option<f64>,
    pub source: Option<String>,
}

#[tauri::command]
pub async fn bili_download_submit(
    app: AppHandle,
    payload: DownloadSubmitPayload,
) -> Result<Value, String> {
    let task_id = download::submit(
        app,
        payload.input,
        payload.bvid,
        payload.page.unwrap_or(1),
        Some(payload.qn),
        payload.in_point_seconds,
        payload.out_point_seconds,
        payload.source,
    )
    .await?;
    Ok(serde_json::json!({ "taskId": task_id }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskIdPayload {
    pub task_id: String,
}

#[tauri::command]
pub fn bili_download_continue_guest(app: AppHandle, payload: TaskIdPayload) -> Result<Value, String> {
    download::continue_guest(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[tauri::command]
pub fn bili_download_resume_after_login(
    app: AppHandle,
    payload: TaskIdPayload,
) -> Result<Value, String> {
    download::resume_after_login(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[tauri::command]
pub fn bili_download_pause(app: AppHandle, payload: TaskIdPayload) -> Result<Value, String> {
    download::pause(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[tauri::command]
pub fn bili_download_resume(app: AppHandle, payload: TaskIdPayload) -> Result<Value, String> {
    download::resume(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[tauri::command]
pub fn bili_download_cancel(app: AppHandle, payload: TaskIdPayload) -> Result<Value, String> {
    download::cancel(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[tauri::command]
pub fn bili_download_remove(app: AppHandle, payload: TaskIdPayload) -> Result<Value, String> {
    download::remove_task(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedownloadPayload {
    pub task_id: String,
    pub qn: u32,
}

#[tauri::command]
pub async fn bili_download_redownload(
    app: AppHandle,
    payload: RedownloadPayload,
) -> Result<Value, String> {
    let task = download::get_task(&payload.task_id).ok_or_else(|| "任务不存在".to_string())?;
    let task_id = download::submit(
        app,
        None,
        Some(task.bvid),
        task.page,
        Some(payload.qn),
        task.pending_in,
        task.pending_out,
        Some("redownload".to_string()),
    )
    .await?;
    Ok(serde_json::json!({ "taskId": task_id }))
}

#[tauri::command]
pub fn bili_download_list() -> Result<Value, String> {
    Ok(serde_json::json!({ "tasks": download::list_tasks() }))
}

#[tauri::command]
pub fn bili_download_open_convert(payload: TaskIdPayload) -> Result<Value, String> {
    download::open_convert(&payload.task_id)
}

#[tauri::command]
pub fn bili_download_accept_downgrade(
    app: AppHandle,
    payload: TaskIdPayload,
) -> Result<Value, String> {
    download::accept_downgrade(app, &payload.task_id)?;
    Ok(serde_json::json!({ "ok": true }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDeleteScope {
    pub scope: String,
    pub task_id: Option<String>,
    pub cache_key: Option<String>,
    pub expected_total_count: Option<u32>,
}

#[tauri::command]
pub fn bili_cache_preview_delete(
    app: AppHandle,
    payload: CacheDeleteScope,
) -> Result<CacheDeletePreview, String> {
    let task_key = payload.task_id.as_ref().and_then(|id| {
        download::get_task(id)
            .and_then(|t| t.cache_key)
    });
    cache::preview_delete(
        &app,
        &payload.scope,
        payload.task_id.as_deref(),
        payload.cache_key.as_deref(),
        task_key.as_deref(),
    )
}

#[tauri::command]
pub fn bili_cache_confirm_delete(
    app: AppHandle,
    payload: CacheDeleteScope,
) -> Result<Value, String> {
    let preview = bili_cache_preview_delete(app.clone(), CacheDeleteScope {
        scope: payload.scope.clone(),
        task_id: payload.task_id.clone(),
        cache_key: payload.cache_key.clone(),
        expected_total_count: None,
    })?;
    if let Some(expected) = payload.expected_total_count {
        if expected != preview.total_count {
            return Err("删除预览已变化，请重试".to_string());
        }
    }
    let keys: Vec<String> = if payload.scope == "one" {
        if let Some(k) = payload.cache_key.clone().or_else(|| {
            payload.task_id.as_ref().and_then(|id| {
                download::get_task(id).and_then(|t| t.cache_key)
            })
        }) {
            vec![k]
        } else {
            preview.items.iter().map(|i| i.cache_key.clone()).collect()
        }
    } else {
        vec![]
    };
    let removed = cache::confirm_delete(&app, &payload.scope, &keys)?;
    if payload.scope == "one" {
        download::mark_cleared_for_keys(&keys);
    } else {
        let preview_keys: Vec<String> = preview.items.iter().map(|i| i.cache_key.clone()).collect();
        download::mark_cleared_for_keys(&preview_keys);
        for t in download::list_tasks() {
            if let Some(ref path) = t.local_path {
                if !std::path::Path::new(path).is_file() {
                    if let Some(ref k) = t.cache_key {
                        download::mark_cleared_for_keys(&[k.clone()]);
                    }
                }
            }
        }
    }
    Ok(serde_json::json!({ "ok": true, "removedCount": removed }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetLocationPayload {
    pub mode: CacheLocationMode,
    pub custom_path: Option<String>,
    pub relocate_policy: Option<String>,
}

#[tauri::command]
pub fn bili_cache_set_location(
    app: AppHandle,
    payload: SetLocationPayload,
) -> Result<Value, String> {
    let cleared = cache::set_location(
        &app,
        payload.mode,
        payload.custom_path,
        payload.relocate_policy.as_deref(),
    )?;
    if !cleared.is_empty() {
        download::mark_cleared_for_keys(&cleared);
    }
    Ok(serde_json::json!({ "ok": true, "clearedCount": cleared.len() }))
}

#[tauri::command]
pub fn bili_cache_resolve_root(app: AppHandle) -> Result<Value, String> {
    cache::resolve_root_dto(&app)
}
