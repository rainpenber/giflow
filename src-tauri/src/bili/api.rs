//! 稿件解析 / wbi playurl / 画质列表（US2）

use serde::Deserialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use tauri::AppHandle;
use url::Url;

use super::auth;
use super::http::shared_client;
use super::wbi;
use super::{quality_label_fallback, VideoQuality};

const VIEW_URL: &str = "https://api.bilibili.com/x/web-interface/view";
const PLAYURL_URL: &str = "https://api.bilibili.com/x/player/wbi/playurl";

#[derive(Debug, Clone, Deserialize)]
struct ApiEnvelope<T> {
    code: i64,
    #[serde(default)]
    message: String,
    data: Option<T>,
}

#[derive(Debug, Clone, Deserialize)]
struct ViewData {
    bvid: Option<String>,
    title: Option<String>,
    #[serde(default)]
    pic: Option<String>,
    #[serde(default)]
    pages: Vec<ViewPage>,
    #[serde(default)]
    redirect_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct ViewPage {
    cid: i64,
    page: u32,
    #[serde(default)]
    part: String,
}

#[derive(Debug, Clone, Deserialize)]
struct PlayurlData {
    #[serde(default)]
    support_formats: Vec<SupportFormat>,
    #[serde(default)]
    dash: Option<DashData>,
    #[serde(default)]
    v_voucher: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SupportFormat {
    quality: u32,
    #[serde(default)]
    new_description: Option<String>,
    #[serde(default)]
    display_desc: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct DashData {
    #[serde(default)]
    video: Vec<DashStream>,
    #[serde(default)]
    audio: Vec<DashStream>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DashStream {
    pub id: u32,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub backup_url: Vec<String>,
    #[serde(default)]
    pub codecid: u32,
    #[serde(default)]
    pub width: u32,
    #[serde(default)]
    pub height: u32,
    #[serde(default)]
    pub bandwidth: u64,
}

/// 从用户输入解析 BV / 链接，返回规范化 bvid 与可选分 P
pub fn parse_input(input: &str) -> Result<(String, Option<u32>), String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("请输入 BV 号或投稿链接".to_string());
    }

    // 纯 BV
    if let Some(bvid) = normalize_bvid(trimmed) {
        return Ok((bvid, None));
    }

    // av 号
    if let Some(rest) = trimmed
        .strip_prefix("av")
        .or_else(|| trimmed.strip_prefix("AV"))
    {
        if rest.chars().all(|c| c.is_ascii_digit()) && !rest.is_empty() {
            return Err("暂请使用 BV 号或带 BV 的投稿链接（av 将在后续支持）".to_string());
        }
    }

    let url = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        Url::parse(trimmed).map_err(|_| "链接无法解析".to_string())?
    } else {
        return Err("无法识别的输入，请粘贴 BV 号或 bilibili.com/video/ 链接".to_string());
    };

    let host = url.host_str().unwrap_or("");
    if !(host.contains("bilibili.com") || host.contains("b23.tv")) {
        return Err("仅支持 B 站投稿视频链接".to_string());
    }

    let path = url.path();
    if path.contains("/bangumi/") || path.contains("/cheese/") {
        return Err("暂不支持番剧或课程链接".to_string());
    }

    let mut bvid = None;
    for seg in path.split('/') {
        if let Some(bv) = normalize_bvid(seg) {
            bvid = Some(bv);
            break;
        }
    }
    let bvid = bvid.ok_or_else(|| "链接中未找到 BV 号，本版仅支持投稿视频".to_string())?;

    let page = url
        .query_pairs()
        .find(|(k, _)| k == "p")
        .and_then(|(_, v)| v.parse::<u32>().ok())
        .filter(|&p| p >= 1);

    Ok((bvid, page))
}

fn normalize_bvid(s: &str) -> Option<String> {
    let s = s.trim().trim_end_matches('/');
    if s.len() >= 3 {
        let prefix = &s[..2];
        if prefix.eq_ignore_ascii_case("BV")
            && s[2..].chars().all(|c| c.is_ascii_alphanumeric())
        {
            return Some(format!("BV{}", &s[2..]));
        }
    }
    None
}

fn cookie_header(app: &AppHandle) -> Option<String> {
    auth::load_session(app).cookie_header()
}

/// 解析稿件：标题、分 P；拒绝番剧 redirect
pub async fn resolve(app: &AppHandle, input: &str) -> Result<Value, String> {
    let (bvid, suggested_page) = parse_input(input)?;
    let client = shared_client();
    let mut req = client.get(VIEW_URL).query(&[("bvid", bvid.as_str())]);
    if let Some(cookie) = cookie_header(app) {
        req = req.header(reqwest::header::COOKIE, cookie);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    let body: ApiEnvelope<ViewData> = resp.json().await.map_err(|e| e.to_string())?;

    match body.code {
        0 => {}
        -404 => return Err("视频不存在或已下架".to_string()),
        62002 => return Err("视频不可见".to_string()),
        62012 => return Err("视频仅 UP 主可见".to_string()),
        -403 => return Err("没有权限查看该视频".to_string()),
        other => {
            return Err(format!(
                "获取稿件失败: {} ({})",
                body.message, other
            ));
        }
    }

    let data = body.data.ok_or_else(|| "稿件响应无 data".to_string())?;
    if let Some(ref redir) = data.redirect_url {
        if !redir.is_empty() {
            return Err("暂不支持番剧/影视等跳转稿件".to_string());
        }
    }

    let bvid = data.bvid.unwrap_or(bvid);
    let title = data.title.unwrap_or_else(|| bvid.clone());
    let cover_url = data.pic.map(|p| {
        if p.starts_with("//") {
            format!("https:{}", p)
        } else if p.starts_with("http://") {
            p.replacen("http://", "https://", 1)
        } else {
            p
        }
    });
    let pages: Vec<Value> = data
        .pages
        .iter()
        .map(|p| {
            serde_json::json!({
                "page": p.page,
                "cid": p.cid.to_string(),
                "part": p.part,
            })
        })
        .collect();

    if pages.is_empty() {
        return Err("稿件没有可用分 P".to_string());
    }

    Ok(serde_json::json!({
        "bvid": bvid,
        "title": title,
        "coverUrl": cover_url,
        "pages": pages,
        "suggestedPage": suggested_page,
    }))
}

async fn fetch_playurl(
    app: &AppHandle,
    bvid: &str,
    cid: &str,
    qn: u32,
    force_wbi_refresh: bool,
) -> Result<PlayurlData, String> {
    // 与 yutto 一致：请求高 qn（如 127）以便 dash.video 返回账号可下的各档；
    // 不传 qn 时接口常只给低清流，但 support_formats 仍列出高档 → 误报 QUALITY_DENIED。
    let mut params = BTreeMap::new();
    params.insert("bvid".to_string(), bvid.to_string());
    params.insert("cid".to_string(), cid.to_string());
    params.insert("qn".to_string(), qn.to_string());
    params.insert("fnver".to_string(), "0".to_string());
    params.insert("fnval".to_string(), "4048".to_string());
    params.insert("fourk".to_string(), "1".to_string());
    params.insert("otype".to_string(), "json".to_string());

    if force_wbi_refresh {
        let _ = wbi::get_mixin_key(true).await?;
    }
    let query = wbi::sign_params(params).await?;
    let url = format!("{}?{}", PLAYURL_URL, query);

    let client = shared_client();
    let mut req = client.get(&url);
    if let Some(cookie) = cookie_header(app) {
        req = req.header(reqwest::header::COOKIE, cookie);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let body: ApiEnvelope<PlayurlData> = resp.json().await.map_err(|e| e.to_string())?;
    if body.code != 0 {
        return Err(format!(
            "取流失败: {} (code={}, http={}, qn={})",
            body.message, body.code, status, qn
        ));
    }
    body.data.ok_or_else(|| "playurl 无 data".to_string())
}

/// 列出**实际可下载**画质（以 dash.video 为准；请求 qn=127 拉齐流）
pub async fn list_qualities(app: &AppHandle, bvid: &str, cid: &str) -> Result<Value, String> {
    let mut data = fetch_playurl(app, bvid, cid, 127, false).await?;
    if data.v_voucher.is_some() && data.dash.is_none() {
        data = fetch_playurl(app, bvid, cid, 127, true).await?;
        if data.v_voucher.is_some() && data.dash.is_none() {
            return Err("取流被风控（v_voucher），请稍后重试或重新登录".to_string());
        }
    }

    let mut by_qn: HashMap<u32, VideoQuality> = HashMap::new();

    // 文案优先用 support_formats
    for fmt in &data.support_formats {
        let label = fmt
            .new_description
            .clone()
            .or_else(|| fmt.display_desc.clone())
            .unwrap_or_else(|| quality_label_fallback(fmt.quality).to_string());
        by_qn.insert(
            fmt.quality,
            VideoQuality {
                qn: fmt.quality,
                label,
                width: None,
                height: None,
            },
        );
    }

    // 仅保留 dash 中真实存在的档位（可下载）
    let mut downloadable: HashMap<u32, VideoQuality> = HashMap::new();
    if let Some(dash) = &data.dash {
        for v in &dash.video {
            let mut q = by_qn.remove(&v.id).unwrap_or_else(|| VideoQuality {
                qn: v.id,
                label: quality_label_fallback(v.id).to_string(),
                width: None,
                height: None,
            });
            if v.width > 0 {
                q.width = Some(v.width);
            }
            if v.height > 0 {
                q.height = Some(v.height);
            }
            downloadable.insert(v.id, q);
        }
    }

    let mut qualities: Vec<VideoQuality> = downloadable.into_values().collect();
    qualities.sort_by_key(|q| std::cmp::Reverse(q.qn));

    if qualities.is_empty() {
        // 回退：至少展示 support_formats（并标注可能无法取流）
        let mut fallback: Vec<VideoQuality> = by_qn.into_values().collect();
        fallback.sort_by_key(|q| std::cmp::Reverse(q.qn));
        if fallback.is_empty() {
            return Err("未获取到可用画质（可能需要登录，或被风控）".to_string());
        }
        tracing::warn!(bvid, cid, "playurl dash empty; falling back to support_formats only");
        return Ok(serde_json::json!({
            "qualities": fallback,
            "warning": "接口未返回 DASH 流，列表可能不可全部下载",
        }));
    }

    Ok(serde_json::json!({ "qualities": qualities }))
}

/// 按目标 qn 选视频流（同档优先 codecid=7 AVC）与音频流
pub async fn select_dash_streams(
    app: &AppHandle,
    bvid: &str,
    cid: &str,
    target_qn: u32,
) -> Result<(DashStream, DashStream, u32), String> {
    // 请求目标档（并带 fourk）；若 dash 仍无该档，再试 qn=127 拉齐后筛选
    let mut data = fetch_playurl(app, bvid, cid, target_qn.max(80), false).await?;
    if data.v_voucher.is_some() && data.dash.is_none() {
        data = fetch_playurl(app, bvid, cid, target_qn.max(80), true).await?;
    }
    if data.dash.as_ref().map(|d| d.video.iter().any(|v| v.id == target_qn)) != Some(true) {
        data = fetch_playurl(app, bvid, cid, 127, false).await?;
        if data.v_voucher.is_some() && data.dash.is_none() {
            data = fetch_playurl(app, bvid, cid, 127, true).await?;
        }
    }

    let dash = data
        .dash
        .ok_or_else(|| "无 DASH 流，无法下载（可能被风控或未登录）".to_string())?;

    let available: Vec<u32> = {
        let mut ids: Vec<u32> = dash.video.iter().map(|v| v.id).collect();
        ids.sort_unstable_by(|a, b| b.cmp(a));
        ids.dedup();
        ids
    };

    let candidates: Vec<&DashStream> = dash.video.iter().filter(|v| v.id == target_qn).collect();
    let video = if !candidates.is_empty() {
        candidates
            .iter()
            .min_by_key(|v| match v.codecid {
                7 => 0u8,
                12 => 1,
                13 => 2,
                _ => 9,
            })
            .copied()
            .cloned()
    } else {
        let avail = available
            .iter()
            .map(|q| format!("{}({})", q, quality_label_fallback(*q)))
            .collect::<Vec<_>>()
            .join(", ");
        return Err(format!(
            "QUALITY_DENIED:{}|available:[{}]|hint:当前账号/会话无法取得该档 DASH 流",
            target_qn, avail
        ));
    };

    let video = video.ok_or_else(|| format!("QUALITY_DENIED:{}", target_qn))?;

    let audio = dash
        .audio
        .iter()
        .max_by_key(|a| a.bandwidth)
        .cloned()
        .ok_or_else(|| "无可用音轨".to_string())?;

    Ok((video, audio, target_qn))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_bvid_plain() {
        let (bv, p) = parse_input("BV1xx411c7mD").unwrap();
        assert_eq!(bv, "BV1xx411c7mD");
        assert!(p.is_none());
    }

    #[test]
    fn parse_url_with_p() {
        let (bv, p) = parse_input("https://www.bilibili.com/video/BV1xx411c7mD?p=2").unwrap();
        assert_eq!(bv, "BV1xx411c7mD");
        assert_eq!(p, Some(2));
    }

    #[test]
    fn reject_bangumi() {
        let err = parse_input("https://www.bilibili.com/bangumi/play/ep123").unwrap_err();
        assert!(err.contains("番剧") || err.contains("不支持"));
    }
}
