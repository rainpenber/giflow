//! 扫码登录与会话持久化（US1）

use base64::Engine;
use qrcode::QrCode;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Cursor;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use url::Url;

use super::http::shared_client;
use super::BiliAuthStatus;

const AUTH_FILENAME: &str = "bili_auth.json";
const QR_GENERATE: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode/generate";
const QR_POLL: &str = "https://passport.bilibili.com/x/passport-login/web/qrcode/poll";
const NAV_URL: &str = "https://api.bilibili.com/x/web-interface/nav";

/// 本地持久化会话（含敏感字段，仅后端读写）
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BiliAuthSession {
    pub is_logged_in: bool,
    pub sessdata: String,
    pub bili_jct: Option<String>,
    pub mid: Option<String>,
    pub uname: Option<String>,
    pub vip_status: bool,
    pub vip_type: Option<i32>,
    pub updated_at: i64,
    pub valid: bool,
}

impl BiliAuthSession {
    pub fn to_status(&self) -> BiliAuthStatus {
        BiliAuthStatus {
            is_logged_in: self.is_logged_in && self.valid && !self.sessdata.is_empty(),
            uname: self.uname.clone(),
            vip_status: if self.is_logged_in {
                Some(self.vip_status)
            } else {
                None
            },
            vip_type: self.vip_type,
            valid: self.valid,
        }
    }

    pub fn cookie_header(&self) -> Option<String> {
        if self.sessdata.is_empty() {
            return None;
        }
        let mut parts = vec![format!("SESSDATA={}", self.sessdata)];
        if let Some(ref jct) = self.bili_jct {
            if !jct.is_empty() {
                parts.push(format!("bili_jct={}", jct));
            }
        }
        if let Some(ref mid) = self.mid {
            if !mid.is_empty() {
                parts.push(format!("DedeUserID={}", mid));
            }
        }
        Some(parts.join("; "))
    }
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn auth_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(AUTH_FILENAME))
}

pub fn load_session(app: &AppHandle) -> BiliAuthSession {
    let Ok(path) = auth_path(app) else {
        return BiliAuthSession::default();
    };
    if !path.exists() {
        return BiliAuthSession::default();
    }
    match fs::read_to_string(&path) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(e) => {
            tracing::warn!(error = %e, "bili auth: failed to read session file");
            BiliAuthSession::default()
        }
    }
}

pub fn save_session(app: &AppHandle, session: &BiliAuthSession) -> Result<(), String> {
    let path = auth_path(app)?;
    let json = serde_json::to_string_pretty(session).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())?;
    tracing::info!(
        logged_in = session.is_logged_in,
        valid = session.valid,
        has_uname = session.uname.is_some(),
        "bili auth: session saved"
    );
    Ok(())
}

pub fn clear_session(app: &AppHandle) -> Result<(), String> {
    let path = auth_path(app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    tracing::info!("bili auth: session cleared");
    Ok(())
}

pub fn emit_auth_changed(app: &AppHandle, status: &BiliAuthStatus) {
    let payload = serde_json::json!({
        "isLoggedIn": status.is_logged_in,
        "uname": status.uname,
        "vipStatus": status.vip_status,
        "valid": status.valid,
    });
    let _ = app.emit("bili-auth-changed", payload);
}

fn qr_data_url(login_url: &str) -> Result<String, String> {
    let code = QrCode::new(login_url.as_bytes()).map_err(|e| e.to_string())?;
    let img = code
        .render::<image::Luma<u8>>()
        .min_dimensions(240, 240)
        .build();
    let dyn_img = image::DynamicImage::ImageLuma8(img);
    let mut buf = Vec::new();
    {
        let mut cursor = Cursor::new(&mut buf);
        dyn_img
            .write_to(&mut cursor, image::ImageFormat::Png)
            .map_err(|e| e.to_string())?;
    }
    let b64 = base64::engine::general_purpose::STANDARD.encode(&buf);
    Ok(format!("data:image/png;base64,{}", b64))
}

#[derive(Deserialize)]
struct ApiEnvelope<T> {
    code: i64,
    #[serde(default)]
    message: String,
    data: Option<T>,
}

#[derive(Deserialize)]
struct QrGenerateData {
    url: String,
    qrcode_key: String,
}

#[derive(Deserialize)]
struct QrPollData {
    /// 业务状态：86101 / 86090 / 86038 / 0
    code: i64,
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    message: Option<String>,
}

#[derive(Deserialize)]
struct NavData {
    #[serde(rename = "isLogin", default)]
    is_login: bool,
    #[serde(default)]
    mid: Option<serde_json::Value>,
    #[serde(default)]
    uname: Option<String>,
    #[serde(rename = "vipStatus", default)]
    vip_status: Option<i64>,
    #[serde(rename = "vipType", default)]
    vip_type: Option<i64>,
}

fn mid_to_string(v: Option<serde_json::Value>) -> Option<String> {
    match v {
        Some(serde_json::Value::Number(n)) => Some(n.to_string()),
        Some(serde_json::Value::String(s)) => Some(s),
        _ => None,
    }
}

fn extract_query_param(url_str: &str, key: &str) -> Option<String> {
    let url = Url::parse(url_str).ok()?;
    for (k, v) in url.query_pairs() {
        if k == key {
            return Some(v.into_owned());
        }
    }
    None
}

fn cookies_from_set_cookie(headers: &reqwest::header::HeaderMap) -> (Option<String>, Option<String>, Option<String>) {
    let mut sessdata = None;
    let mut bili_jct = None;
    let mut dede = None;
    for val in headers.get_all(reqwest::header::SET_COOKIE) {
        let Ok(s) = val.to_str() else { continue };
        let first = s.split(';').next().unwrap_or("");
        if let Some((name, value)) = first.split_once('=') {
            match name.trim() {
                "SESSDATA" => sessdata = Some(value.to_string()),
                "bili_jct" => bili_jct = Some(value.to_string()),
                "DedeUserID" => dede = Some(value.to_string()),
                _ => {}
            }
        }
    }
    (sessdata, bili_jct, dede)
}

/// 申请二维码
pub async fn start_qr() -> Result<(String, String), String> {
    let client = shared_client();
    let resp = client
        .get(QR_GENERATE)
        .query(&[("source", "main-fe-header")])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: ApiEnvelope<QrGenerateData> = resp.json().await.map_err(|e| e.to_string())?;
    if body.code != 0 {
        return Err(format!("获取二维码失败: {} ({})", body.message, body.code));
    }
    let data = body.data.ok_or_else(|| "获取二维码失败: 无 data".to_string())?;
    let data_url = qr_data_url(&data.url)?;
    Ok((data.qrcode_key, data_url))
}

/// 轮询一次；confirmed 时写会话并返回
pub async fn poll_qr(app: &AppHandle, qrcode_key: &str) -> Result<serde_json::Value, String> {
    let client = shared_client();
    let resp = client
        .get(QR_POLL)
        .query(&[("qrcode_key", qrcode_key), ("source", "main-fe-header")])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let set_cookie_headers = resp.headers().clone();
    let body: ApiEnvelope<QrPollData> = resp.json().await.map_err(|e| e.to_string())?;
    if body.code != 0 {
        return Err(format!("轮询失败: {} ({})", body.message, body.code));
    }
    let data = body.data.ok_or_else(|| "轮询失败: 无 data".to_string())?;

    let status = match data.code {
        86101 => "pending",
        86090 => "scanned",
        86038 => "expired",
        0 => "confirmed",
        other => {
            return Err(format!(
                "未知扫码状态 {}: {}",
                other,
                data.message.unwrap_or_default()
            ));
        }
    };

    if status != "confirmed" {
        return Ok(serde_json::json!({ "status": status }));
    }

    let redirect = data.url.clone().unwrap_or_default();
    let (mut sessdata, mut bili_jct, mut dede) = cookies_from_set_cookie(&set_cookie_headers);

    if !redirect.is_empty() {
        if sessdata.is_none() {
            sessdata = extract_query_param(&redirect, "SESSDATA");
        }
        if bili_jct.is_none() {
            bili_jct = extract_query_param(&redirect, "bili_jct");
        }
        if dede.is_none() {
            dede = extract_query_param(&redirect, "DedeUserID");
        }
        // 跟一次跳转以刷新 Cookie（对齐 yutto）
        if let Ok(follow) = client.get(&redirect).send().await {
            let (s2, j2, d2) = cookies_from_set_cookie(follow.headers());
            if sessdata.is_none() {
                sessdata = s2.or_else(|| extract_query_param(follow.url().as_str(), "SESSDATA"));
            }
            if bili_jct.is_none() {
                bili_jct = j2.or_else(|| extract_query_param(follow.url().as_str(), "bili_jct"));
            }
            if dede.is_none() {
                dede = d2.or_else(|| extract_query_param(follow.url().as_str(), "DedeUserID"));
            }
        }
    }

    let sessdata = sessdata.ok_or_else(|| "登录成功但未获得 SESSDATA".to_string())?;

    let mut session = BiliAuthSession {
        is_logged_in: true,
        sessdata,
        bili_jct,
        mid: dede,
        uname: None,
        vip_status: false,
        vip_type: None,
        updated_at: now_ms(),
        valid: false,
    };
    save_session(app, &session)?;

    // nav 填充展示字段
    session = validate_session(app, true).await?;
    let status_dto = session.to_status();
    emit_auth_changed(app, &status_dto);

    Ok(serde_json::json!({
        "status": "confirmed",
        "isLoggedIn": status_dto.is_logged_in,
        "uname": status_dto.uname,
        "vipStatus": status_dto.vip_status,
    }))
}

/// 用 nav 校验；失败则清会话。`emit` 控制是否发事件
pub async fn validate_session(app: &AppHandle, emit: bool) -> Result<BiliAuthSession, String> {
    let mut session = load_session(app);
    if session.sessdata.is_empty() {
        session.is_logged_in = false;
        session.valid = false;
        if emit {
            emit_auth_changed(app, &session.to_status());
        }
        return Ok(session);
    }

    let client = shared_client();
    let cookie = session
        .cookie_header()
        .ok_or_else(|| "无 Cookie".to_string())?;
    let resp = client
        .get(NAV_URL)
        .header(reqwest::header::COOKIE, cookie)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let body: ApiEnvelope<NavData> = resp.json().await.map_err(|e| e.to_string())?;

    if body.code == -101 || body.code != 0 {
        tracing::info!(code = body.code, "bili auth: nav invalid, clearing session");
        clear_session(app)?;
        let cleared = BiliAuthSession::default();
        if emit {
            emit_auth_changed(app, &cleared.to_status());
        }
        return Ok(cleared);
    }

    let data = body.data.ok_or_else(|| "nav 无 data".to_string())?;
    if !data.is_login {
        clear_session(app)?;
        let cleared = BiliAuthSession::default();
        if emit {
            emit_auth_changed(app, &cleared.to_status());
        }
        return Ok(cleared);
    }

    session.is_logged_in = true;
    session.valid = true;
    session.uname = data.uname;
    session.mid = mid_to_string(data.mid).or(session.mid);
    session.vip_status = data.vip_status.unwrap_or(0) == 1;
    session.vip_type = data.vip_type.map(|v| v as i32);
    session.updated_at = now_ms();
    save_session(app, &session)?;
    if emit {
        emit_auth_changed(app, &session.to_status());
    }
    Ok(session)
}

pub async fn logout(app: &AppHandle) -> Result<(), String> {
    clear_session(app)?;
    emit_auth_changed(app, &BiliAuthStatus {
        is_logged_in: false,
        uname: None,
        vip_status: None,
        vip_type: None,
        valid: false,
    });
    Ok(())
}

/// 启动时后台校验
pub fn spawn_startup_validate(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        match validate_session(&app, true).await {
            Ok(s) => {
                tracing::info!(
                    logged_in = s.is_logged_in,
                    valid = s.valid,
                    "bili auth: startup validate done"
                );
            }
            Err(e) => tracing::warn!(error = %e, "bili auth: startup validate failed"),
        }
    });
}
