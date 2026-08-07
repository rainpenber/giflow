//! 共享 HTTP 客户端：Cookie jar、桌面 UA、Referer、TLS 校验开启

#![allow(dead_code)] // Phase 1–2：客户端供后续 auth/api 使用

use reqwest::header::{HeaderMap, HeaderValue, REFERER, USER_AGENT};
use reqwest::Client;
use std::sync::OnceLock;
use std::time::Duration;

const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const BILI_REFERER: &str = "https://www.bilibili.com";

static SHARED_CLIENT: OnceLock<Client> = OnceLock::new();

fn default_headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static(DESKTOP_UA));
    headers.insert(REFERER, HeaderValue::from_static(BILI_REFERER));
    headers
}

/// 带 Cookie jar 的全局客户端（TLS 校验开启）
pub fn shared_client() -> &'static Client {
    SHARED_CLIENT.get_or_init(|| {
        Client::builder()
            .default_headers(default_headers())
            .cookie_store(true)
            .timeout(Duration::from_secs(60))
            .connect_timeout(Duration::from_secs(20))
            .https_only(true)
            .build()
            .expect("failed to build bilibili HTTP client")
    })
}

/// 新建独立客户端（测试或隔离会话用）
pub fn build_client() -> Result<Client, String> {
    Client::builder()
        .default_headers(default_headers())
        .cookie_store(true)
        .timeout(Duration::from_secs(60))
        .connect_timeout(Duration::from_secs(20))
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())
}

pub fn desktop_ua() -> &'static str {
    DESKTOP_UA
}

pub fn bili_referer() -> &'static str {
    BILI_REFERER
}
