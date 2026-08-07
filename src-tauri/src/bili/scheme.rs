//! giflow://import 解析与处理（US5）

use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use url::Url;

use super::download;

const FORBIDDEN_QUERY_KEYS: &[&str] = &["SESSDATA", "cookie", "bili_jct", "DedeUserID", "sid"];
const DEDUPE_WINDOW: Duration = Duration::from_secs(8);

static RECENT_IMPORTS: Mutex<Option<HashMap<String, Instant>>> = Mutex::new(None);

/// 语义去重键（忽略 URL 编码/参数顺序差异）
fn semantic_dedupe_key(raw: &str) -> String {
    match parse_import_url(raw) {
        Ok(i) => format!(
            "{}|{}|{:.2}|{:.2}|{}",
            i.bvid.to_ascii_lowercase(),
            i.page,
            i.in_point_seconds,
            i.out_point_seconds,
            i.qn.map(|q| q.to_string()).unwrap_or_else(|| "auto".into())
        ),
        Err(_) => raw.trim().to_ascii_lowercase(),
    }
}

/// 短时去重：single-instance 转发 + on_open_url / 冷启动多路可能连发同一导入
fn should_skip_duplicate(raw: &str) -> bool {
    let key = semantic_dedupe_key(raw);
    let now = Instant::now();
    let mut guard = RECENT_IMPORTS.lock().unwrap_or_else(|e| e.into_inner());
    let map = guard.get_or_insert_with(HashMap::new);
    map.retain(|_, t| now.duration_since(*t) < DEDUPE_WINDOW);
    if let Some(prev) = map.get(&key) {
        if now.duration_since(*prev) < DEDUPE_WINDOW {
            return true;
        }
    }
    map.insert(key, now);
    false
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepLinkImport {
    pub bvid: String,
    pub page: u32,
    pub in_point_seconds: f64,
    pub out_point_seconds: f64,
    /// None = qn=auto，由下载侧选最大可用画质
    pub qn: Option<u32>,
}

/// 解析 `giflow://import?...`；非法返回 Err（可读文案）
pub fn parse_import_url(raw: &str) -> Result<DeepLinkImport, String> {
    let url = Url::parse(raw.trim()).map_err(|e| format!("无效的深链: {}", e))?;
    if !url.scheme().eq_ignore_ascii_case("giflow") {
        return Err(format!("不支持的协议: {}", url.scheme()));
    }

    let host = url.host_str().unwrap_or("").to_ascii_lowercase();
    let path = url.path().trim_matches('/').to_ascii_lowercase();
    // 常见：giflow://import?... → host=import
    let is_import = host == "import" || path == "import" || path.starts_with("import/");
    if !is_import {
        return Err("深链须为 giflow://import?...".to_string());
    }

    let pairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    for (k, _) in &pairs {
        if FORBIDDEN_QUERY_KEYS
            .iter()
            .any(|f| k.eq_ignore_ascii_case(f))
        {
            tracing::warn!(key = %k, "deep-link ignored credential query param");
        }
    }

    let get = |name: &str| -> Option<String> {
        pairs
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.clone())
    };

    let bvid = normalize_bvid(&get("bvid").ok_or_else(|| "深链缺少 bvid".to_string())?)?;
    let page = get("p")
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(1)
        .max(1);
    let in_point = get("in")
        .ok_or_else(|| "深链缺少 in".to_string())?
        .parse::<f64>()
        .map_err(|_| "深链 in 无效".to_string())?;
    let out_point = get("out")
        .ok_or_else(|| "深链缺少 out".to_string())?
        .parse::<f64>()
        .map_err(|_| "深链 out 无效".to_string())?;
    if !(out_point > in_point) {
        return Err("深链要求 out > in".to_string());
    }
    let qn = match get("qn") {
        None => None,
        Some(s) if s.eq_ignore_ascii_case("auto") || s.trim().is_empty() => None,
        Some(s) => Some(s.parse::<u32>().map_err(|_| "深链 qn 无效".to_string())?),
    };

    Ok(DeepLinkImport {
        bvid,
        page,
        in_point_seconds: in_point,
        out_point_seconds: out_point,
        qn,
    })
}

fn normalize_bvid(raw: &str) -> Result<String, String> {
    let s = raw.trim();
    if s.len() >= 10 {
        let prefix = &s[..2];
        if prefix.eq_ignore_ascii_case("BV") {
            return Ok(format!("BV{}", &s[2..]));
        }
    }
    Err("无效的 bvid".to_string())
}

/// 处理一条深链：emit + 提交下载（缓存命中则立即 completed）
pub async fn handle_url(app: AppHandle, raw: &str) -> Result<String, String> {
    let import = parse_import_url(raw)?;
    let _ = app.emit("deep-link-import", &import);
    let task_id = download::submit(
        app,
        None,
        Some(import.bvid.clone()),
        import.page,
        import.qn,
        Some(import.in_point_seconds),
        Some(import.out_point_seconds),
        Some("scheme".into()),
    )
    .await?;
    Ok(task_id)
}

pub fn spawn_handle(app: AppHandle, raw: String) {
    if should_skip_duplicate(&raw) {
        tracing::info!(url = %raw, "deep-link skipped (duplicate)");
        return;
    }
    tauri::async_runtime::spawn(async move {
        match handle_url(app.clone(), &raw).await {
            Ok(id) => tracing::info!(task_id = %id, url = %raw, "deep-link handled"),
            Err(e) => {
                tracing::warn!(error = %e, url = %raw, "deep-link failed");
                let _ = app.emit(
                    "deep-link-error",
                    serde_json::json!({ "error": e, "url": raw }),
                );
            }
        }
    });
}

pub fn extract_giflow_urls(args: &[String]) -> Vec<String> {
    args.iter()
        .filter(|a| a.to_ascii_lowercase().starts_with("giflow://"))
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_ok() {
        let u = "giflow://import?bvid=BV1xx411c7mD&p=2&in=1.5&out=9.2&qn=80";
        let r = parse_import_url(u).unwrap();
        assert_eq!(r.bvid, "BV1xx411c7mD");
        assert_eq!(r.page, 2);
        assert!((r.in_point_seconds - 1.5).abs() < 1e-6);
        assert_eq!(r.qn, Some(80));
    }

    #[test]
    fn parse_qn_auto() {
        let u = "giflow://import?bvid=BV1xx411c7mD&in=1&out=2&qn=auto";
        let r = parse_import_url(u).unwrap();
        assert_eq!(r.qn, None);
    }

    #[test]
    fn parse_qn_missing_is_auto() {
        let u = "giflow://import?bvid=BV1xx411c7mD&in=1&out=2";
        let r = parse_import_url(u).unwrap();
        assert_eq!(r.qn, None);
    }

    #[test]
    fn reject_out_le_in() {
        let u = "giflow://import?bvid=BV1xx411c7mD&in=10&out=10&qn=80";
        assert!(parse_import_url(u).is_err());
    }

    #[test]
    fn ignore_cookie_param() {
        let u = "giflow://import?bvid=BV1xx411c7mD&in=1&out=2&qn=32&SESSDATA=secret";
        let r = parse_import_url(u).unwrap();
        assert_eq!(r.qn, Some(32));
    }
}
