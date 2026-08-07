//! Wbi 签名：nav wbi_img → mixin_key → w_rid / wts
//! 算法见 ref/bilibili-API-collect-backup/docs/misc/sign/wbi.md

#![allow(dead_code)] // Phase 1–2：签名 API 供 US2 playurl 调用

use md5::{Digest, Md5};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use super::http::shared_client;

const MIXIN_KEY_ENC_TAB: [u8; 64] = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29,
    28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25,
    54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

#[derive(Debug, Clone)]
struct WbiKeys {
    img_key: String,
    sub_key: String,
    /// Unix day for cache invalidation
    day: i64,
}

static WBI_CACHE: Mutex<Option<WbiKeys>> = Mutex::new(None);

fn unix_day() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| (d.as_secs() / 86_400) as i64)
        .unwrap_or(0)
}

fn key_from_url(url: &str) -> String {
    url.rsplit('/')
        .next()
        .unwrap_or("")
        .split('.')
        .next()
        .unwrap_or("")
        .to_string()
}

/// 打乱重排得到 mixin_key（前 32 字符）
pub fn gen_mixin_key(img_key: &str, sub_key: &str) -> String {
    let raw = format!("{}{}", img_key, sub_key);
    let raw_bytes = raw.as_bytes();
    let mut out = String::with_capacity(32);
    for &idx in MIXIN_KEY_ENC_TAB.iter() {
        if let Some(&b) = raw_bytes.get(idx as usize) {
            out.push(b as char);
        }
    }
    out.truncate(32);
    out
}

/// 百分号编码：空格→%20，十六进制大写（对齐 encodeURIComponent）
pub fn encode_uri_component(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'!' | b'~' | b'*'
            | b'\'' | b'(' | b')' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// 对参数表签名，返回带 `wts` / `w_rid` 的 query 串（已排序编码）
pub fn sign_query(params: &BTreeMap<String, String>, mixin_key: &str) -> String {
    let wts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string());

    let mut signed = params.clone();
    signed.insert("wts".to_string(), wts);

    let query: String = signed
        .iter()
        .map(|(k, v)| format!("{}={}", encode_uri_component(k), encode_uri_component(v)))
        .collect::<Vec<_>>()
        .join("&");

    let mut hasher = Md5::new();
    hasher.update(format!("{}{}", query, mixin_key).as_bytes());
    let w_rid = format!("{:x}", hasher.finalize());

    format!("{}&w_rid={}", query, w_rid)
}

#[derive(Deserialize)]
struct NavResp {
    data: Option<NavData>,
}

#[derive(Deserialize)]
struct NavData {
    wbi_img: Option<WbiImg>,
}

#[derive(Deserialize)]
struct WbiImg {
    img_url: Option<String>,
    sub_url: Option<String>,
}

async fn fetch_wbi_keys_from_nav() -> Result<(String, String), String> {
    let client = shared_client();
    let resp = client
        .get("https://api.bilibili.com/x/web-interface/nav")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: NavResp = resp.json().await.map_err(|e| e.to_string())?;
    let img = body
        .data
        .and_then(|d| d.wbi_img)
        .ok_or_else(|| "nav 响应缺少 wbi_img".to_string())?;
    let img_url = img.img_url.ok_or_else(|| "缺少 img_url".to_string())?;
    let sub_url = img.sub_url.ok_or_else(|| "缺少 sub_url".to_string())?;
    Ok((key_from_url(&img_url), key_from_url(&sub_url)))
}

/// 获取（或刷新）当日 mixin_key
pub async fn get_mixin_key(force_refresh: bool) -> Result<String, String> {
    let day = unix_day();
    {
        let guard = WBI_CACHE.lock().map_err(|e| e.to_string())?;
        if !force_refresh {
            if let Some(ref cached) = *guard {
                if cached.day == day {
                    return Ok(gen_mixin_key(&cached.img_key, &cached.sub_key));
                }
            }
        }
    }

    let (img_key, sub_key) = fetch_wbi_keys_from_nav().await?;
    let mixin = gen_mixin_key(&img_key, &sub_key);
    {
        let mut guard = WBI_CACHE.lock().map_err(|e| e.to_string())?;
        *guard = Some(WbiKeys {
            img_key,
            sub_key,
            day,
        });
    }
    Ok(mixin)
}

/// 便捷：签名参数表
pub async fn sign_params(params: BTreeMap<String, String>) -> Result<String, String> {
    let mixin = get_mixin_key(false).await?;
    Ok(sign_query(&params, &mixin))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixin_key_example_from_docs() {
        let mixin = gen_mixin_key(
            "7cd084941338484aae1ad9425b84077c",
            "4932caff0ff746eab6f01bf08b70ac45",
        );
        assert_eq!(mixin, "ea1db124af3c7062474693fa704f4ff8");
    }

    #[test]
    fn encode_space_and_cjk() {
        assert_eq!(encode_uri_component("one one four"), "one%20one%20four");
        assert_eq!(encode_uri_component("五一四"), "%E4%BA%94%E4%B8%80%E5%9B%9B");
    }
}
