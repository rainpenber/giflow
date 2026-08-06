//! B 站下载、登录、缓存与深链模块（003-bilibili-download）

#![allow(dead_code)] // DTO helpers used from later phases

pub mod api;
pub mod auth;
pub mod cache;
pub mod commands;
pub mod download;
pub mod http;
pub mod scheme;
pub mod wbi;

use serde::{Deserialize, Serialize};

/// 前端可见的登录态（不含 Cookie）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BiliAuthStatus {
    pub is_logged_in: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uname: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vip_status: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vip_type: Option<i32>,
    pub valid: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DownloadTaskStatus {
    Suspended,
    Queued,
    Downloading,
    Paused,
    Completed,
    Failed,
    Cancelled,
    Cleared,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoQuality {
    pub qn: u32,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTaskDto {
    pub id: String,
    pub bvid: String,
    pub page: u32,
    pub cid: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover_url: Option<String>,
    pub target_qn: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effective_qn: Option<u32>,
    pub status: DownloadTaskStatus,
    pub progress_percent: f64,
    pub progress_message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_log: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cache_key: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub local_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_in: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pending_out: Option<f64>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CacheLocationMode {
    AppData,
    BesideExe,
    Custom,
}

impl Default for CacheLocationMode {
    fn default() -> Self {
        Self::AppData
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDeletePreviewItem {
    pub cache_key: String,
    pub title: String,
    pub file_path: String,
    pub file_size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheDeletePreview {
    pub items: Vec<CacheDeletePreviewItem>,
    pub total_count: u32,
    pub total_bytes: u64,
    pub truncated: bool,
    pub omitted_count: u32,
}

/// qn 兜底文案（列表仍以接口为准）
pub fn quality_label_fallback(qn: u32) -> &'static str {
    match qn {
        6 => "240P 极速",
        16 => "360P 流畅",
        32 => "480P 清晰",
        64 => "720P 高清",
        74 => "720P60 高帧率",
        80 => "1080P 高清",
        100 => "智能修复",
        112 => "1080P+ 高码率",
        116 => "1080P60 高帧率",
        120 => "4K 超清",
        125 => "HDR 真彩色",
        126 => "杜比视界",
        127 => "8K 超高清",
        129 => "HDR Vivid",
        _ => "未知画质",
    }
}

/// 默认选档：有 80 选 80，否则选列表最大 qn（手动下载表单）
pub fn pick_default_qn(qualities: &[VideoQuality]) -> Option<u32> {
    if qualities.iter().any(|q| q.qn == 80) {
        return Some(80);
    }
    qualities.iter().map(|q| q.qn).max()
}

/// 自动画质：选列表中最大可用 qn
pub fn pick_max_qn(qualities: &[VideoQuality]) -> Option<u32> {
    qualities.iter().map(|q| q.qn).max()
}
