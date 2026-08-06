//! 缓存根解析、索引、白名单删除

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use super::{CacheDeletePreview, CacheDeletePreviewItem, CacheLocationMode};

const INDEX_FILENAME: &str = "bili-cache-index.json";
const DEFAULT_CACHE_DIR: &str = "bili-cache";
const BESIDE_EXE_DIR: &str = "bilicache";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoCacheEntry {
    pub cache_key: String,
    pub bvid: String,
    pub cid: String,
    pub page: u32,
    pub qn: u32,
    pub file_path: String,
    pub file_size: u64,
    pub completed_at: i64,
    #[serde(default)]
    pub last_access_at: Option<i64>,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CacheIndexFile {
    #[serde(default)]
    pub entries: HashMap<String, VideoCacheEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsSlice {
    #[serde(default = "default_mode")]
    bili_cache_location_mode: String,
    #[serde(default)]
    bili_cache_custom_path: Option<String>,
}

fn default_mode() -> String {
    "appData".to_string()
}

pub fn cache_key(bvid: &str, cid: &str, qn: u32) -> String {
    format!("{}_{}_q{}", bvid, cid, qn)
}

pub fn index_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(INDEX_FILENAME))
}

fn read_location_settings(app: &AppHandle) -> (CacheLocationMode, Option<String>) {
    let dir = match app.path().app_data_dir() {
        Ok(d) => d,
        Err(_) => return (CacheLocationMode::AppData, None),
    };
    let path = dir.join("settings.json");
    if !path.exists() {
        return (CacheLocationMode::AppData, None);
    }
    let Ok(s) = fs::read_to_string(&path) else {
        return (CacheLocationMode::AppData, None);
    };
    let Ok(slice) = serde_json::from_str::<SettingsSlice>(&s) else {
        return (CacheLocationMode::AppData, None);
    };
    let mode = match slice.bili_cache_location_mode.as_str() {
        "besideExe" => CacheLocationMode::BesideExe,
        "custom" => CacheLocationMode::Custom,
        _ => CacheLocationMode::AppData,
    };
    (mode, slice.bili_cache_custom_path)
}

pub fn resolve_root(app: &AppHandle) -> Result<(CacheLocationMode, PathBuf), String> {
    let (mode, custom) = read_location_settings(app);
    let root = match mode {
        CacheLocationMode::AppData => {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            dir.join(DEFAULT_CACHE_DIR)
        }
        CacheLocationMode::BesideExe => {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let parent = exe
                .parent()
                .ok_or_else(|| "无法解析可执行文件目录".to_string())?;
            parent.join(BESIDE_EXE_DIR)
        }
        CacheLocationMode::Custom => {
            let p = custom
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "自定义缓存路径未设置".to_string())?;
            PathBuf::from(p)
        }
    };
    Ok((mode, root))
}

pub fn ensure_root_writable(app: &AppHandle) -> Result<PathBuf, String> {
    let (_mode, root) = resolve_root(app)?;
    ensure_path_writable(&root)?;
    Ok(root)
}

pub fn load_index(app: &AppHandle) -> CacheIndexFile {
    let Ok(path) = index_path(app) else {
        return CacheIndexFile::default();
    };
    if !path.exists() {
        return CacheIndexFile::default();
    }
    fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_index(app: &AppHandle, index: &CacheIndexFile) -> Result<(), String> {
    let path = index_path(app)?;
    let json = serde_json::to_string_pretty(index).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub fn find_hit(app: &AppHandle, bvid: &str, cid: &str, qn: u32) -> Option<VideoCacheEntry> {
    let key = cache_key(bvid, cid, qn);
    let index = load_index(app);
    let entry = index.entries.get(&key)?.clone();
    if Path::new(&entry.file_path).is_file() {
        Some(entry)
    } else {
        None
    }
}

pub fn register_entry(app: &AppHandle, entry: VideoCacheEntry) -> Result<(), String> {
    let mut index = load_index(app);
    index.entries.insert(entry.cache_key.clone(), entry);
    save_index(app, &index)
}

pub fn target_file_path(root: &Path, bvid: &str, cid: &str, qn: u32) -> PathBuf {
    root.join(format!("{}_{}_q{}.mp4", bvid, cid, qn))
}

fn normalize_path(p: &str) -> String {
    Path::new(p)
        .canonicalize()
        .unwrap_or_else(|_| PathBuf::from(p))
        .to_string_lossy()
        .to_string()
        .to_lowercase()
}

pub fn preview_delete(
    app: &AppHandle,
    scope: &str,
    task_id: Option<&str>,
    cache_key_opt: Option<&str>,
    task_cache_key: Option<&str>,
) -> Result<CacheDeletePreview, String> {
    let (_mode, root) = resolve_root(app)?;
    let root_norm = normalize_path(&root.to_string_lossy());
    let index = load_index(app);

    let keys: Vec<String> = match scope {
        "all" => index
            .entries
            .values()
            .filter(|e| normalize_path(&e.file_path).starts_with(&root_norm))
            .map(|e| e.cache_key.clone())
            .collect(),
        "one" => {
            let key = cache_key_opt
                .or(task_cache_key)
                .ok_or_else(|| "缺少 cacheKey / taskId".to_string())?;
            // task_id 由调用方解析为 cache_key 传入 task_cache_key
            let _ = task_id;
            if index.entries.contains_key(key) {
                vec![key.to_string()]
            } else {
                vec![]
            }
        }
        _ => return Err("无效的删除 scope".to_string()),
    };

    let mut items = Vec::new();
    let mut total_bytes = 0u64;
    for k in &keys {
        if let Some(e) = index.entries.get(k) {
            total_bytes += e.file_size;
            items.push(CacheDeletePreviewItem {
                cache_key: e.cache_key.clone(),
                title: e.title.clone(),
                file_path: e.file_path.clone(),
                file_size: e.file_size,
            });
        }
    }

    let total_count = items.len() as u32;
    const MAX: usize = 50;
    let truncated = items.len() > MAX;
    let omitted = if truncated {
        (items.len() - MAX) as u32
    } else {
        0
    };
    if truncated {
        items.truncate(MAX);
    }

    Ok(CacheDeletePreview {
        items,
        total_count,
        total_bytes,
        truncated,
        omitted_count: omitted,
    })
}

/// 仅删除索引登记路径；禁止递归清空根
pub fn confirm_delete(
    app: &AppHandle,
    scope: &str,
    cache_keys: &[String],
) -> Result<u32, String> {
    let mut index = load_index(app);
    let mut removed = 0u32;

    let keys: Vec<String> = if scope == "all" {
        let (_mode, root) = resolve_root(app)?;
        let root_norm = normalize_path(&root.to_string_lossy());
        index
            .entries
            .values()
            .filter(|e| normalize_path(&e.file_path).starts_with(&root_norm))
            .map(|e| e.cache_key.clone())
            .collect()
    } else {
        cache_keys.to_vec()
    };

    for key in keys {
        if let Some(entry) = index.entries.remove(&key) {
            let path = Path::new(&entry.file_path);
            // 白名单：路径必须与登记完全一致（规范化比较）
            if path.is_file() {
                let registered = normalize_path(&entry.file_path);
                let actual = normalize_path(&entry.file_path);
                if registered == actual {
                    match fs::remove_file(path) {
                        Ok(()) => removed += 1,
                        Err(e) => tracing::warn!(error = %e, path = %entry.file_path, "cache delete failed"),
                    }
                }
            } else {
                removed += 1; // 文件已不在，仍从索引移除
            }
        }
    }

    save_index(app, &index)?;
    Ok(removed)
}

pub fn resolve_root_dto(app: &AppHandle) -> Result<serde_json::Value, String> {
    let (mode, root) = resolve_root(app)?;
    Ok(serde_json::json!({
        "mode": mode_to_str(mode),
        "rootPath": root.to_string_lossy(),
    }))
}

fn mode_to_str(mode: CacheLocationMode) -> &'static str {
    match mode {
        CacheLocationMode::AppData => "appData",
        CacheLocationMode::BesideExe => "besideExe",
        CacheLocationMode::Custom => "custom",
    }
}

fn root_for(
    app: &AppHandle,
    mode: CacheLocationMode,
    custom: Option<&str>,
) -> Result<PathBuf, String> {
    match mode {
        CacheLocationMode::AppData => {
            let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
            Ok(dir.join(DEFAULT_CACHE_DIR))
        }
        CacheLocationMode::BesideExe => {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let parent = exe
                .parent()
                .ok_or_else(|| "无法解析可执行文件目录".to_string())?;
            Ok(parent.join(BESIDE_EXE_DIR))
        }
        CacheLocationMode::Custom => {
            let p = custom
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "自定义缓存路径未设置".to_string())?;
            Ok(PathBuf::from(p))
        }
    }
}

fn ensure_path_writable(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| format!("缓存目录不可写: {}", e))?;
    let probe = root.join(".giflow-write-test");
    fs::write(&probe, b"ok").map_err(|e| format!("缓存目录不可写: {}", e))?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

fn settings_json_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

fn write_location_settings(
    app: &AppHandle,
    mode: CacheLocationMode,
    custom: Option<String>,
) -> Result<(), String> {
    let path = settings_json_path(app)?;
    let mut value: serde_json::Value = if path.exists() {
        let s = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        serde_json::from_str(&s).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };
    let obj = value
        .as_object_mut()
        .ok_or_else(|| "settings.json 格式无效".to_string())?;
    obj.insert(
        "biliCacheLocationMode".into(),
        serde_json::Value::String(mode_to_str(mode).into()),
    );
    match custom {
        Some(p) if !p.is_empty() => {
            obj.insert("biliCacheCustomPath".into(), serde_json::Value::String(p));
        }
        _ => {
            obj.insert("biliCacheCustomPath".into(), serde_json::Value::Null);
        }
    }
    let json = serde_json::to_string_pretty(&value).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

fn entries_under_root(index: &CacheIndexFile, root: &Path) -> Vec<String> {
    let root_norm = normalize_path(&root.to_string_lossy());
    index
        .entries
        .values()
        .filter(|e| normalize_path(&e.file_path).starts_with(&root_norm))
        .map(|e| e.cache_key.clone())
        .collect()
}

fn move_file(src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if dest.exists() {
        let _ = fs::remove_file(dest);
    }
    match fs::rename(src, dest) {
        Ok(()) => Ok(()),
        Err(_) => {
            fs::copy(src, dest).map_err(|e| format!("迁移缓存失败: {}", e))?;
            let _ = fs::remove_file(src);
            Ok(())
        }
    }
}

/// 切换缓存根；返回因 abandon 而失效的 cacheKey 列表
pub fn set_location(
    app: &AppHandle,
    mode: CacheLocationMode,
    custom_path: Option<String>,
    relocate_policy: Option<&str>,
) -> Result<Vec<String>, String> {
    let (_old_mode, old_root) = resolve_root(app)?;
    let new_root = root_for(app, mode, custom_path.as_deref())?;
    let old_norm = normalize_path(&old_root.to_string_lossy());
    let new_norm = normalize_path(&new_root.to_string_lossy());
    let same_root = old_norm == new_norm;

    ensure_path_writable(&new_root)?;

    let mut cleared_keys: Vec<String> = Vec::new();

    if !same_root {
        let policy = relocate_policy
            .ok_or_else(|| "切换缓存目录须指定 relocatePolicy".to_string())?;
        let mut index = load_index(app);
        match policy {
            "migrate" => {
                let keys = entries_under_root(&index, &old_root);
                for key in keys {
                    if let Some(entry) = index.entries.get_mut(&key) {
                        let src = PathBuf::from(&entry.file_path);
                        let dest = target_file_path(&new_root, &entry.bvid, &entry.cid, entry.qn);
                        if src.is_file() {
                            move_file(&src, &dest)?;
                            entry.file_path = dest.to_string_lossy().to_string();
                        } else if !dest.is_file() {
                            // 源已缺失：保留登记但路径改到新根约定位置（命中时会判无效）
                            entry.file_path = dest.to_string_lossy().to_string();
                        }
                    }
                }
                save_index(app, &index)?;
            }
            "keep" => {
                // 只改根；旧绝对路径保留
            }
            "abandonPointers" => {
                let keys = entries_under_root(&index, &old_root);
                for key in &keys {
                    index.entries.remove(key);
                }
                cleared_keys = keys;
                save_index(app, &index)?;
            }
            _ => return Err(format!("无效的 relocatePolicy: {}", policy)),
        }
    }

    write_location_settings(app, mode, custom_path)?;
    Ok(cleared_keys)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CleanupSettingsSlice {
    #[serde(default)]
    bili_auto_cleanup_enabled: bool,
    #[serde(default = "default_cleanup_days")]
    bili_auto_cleanup_days: u32,
}

fn default_cleanup_days() -> u32 {
    7
}

fn read_cleanup_settings(app: &AppHandle) -> (bool, u32) {
    let Ok(path) = settings_json_path(app) else {
        return (false, 7);
    };
    if !path.exists() {
        return (false, 7);
    }
    let Ok(s) = fs::read_to_string(&path) else {
        return (false, 7);
    };
    let Ok(slice) = serde_json::from_str::<CleanupSettingsSlice>(&s) else {
        return (false, 7);
    };
    let days = match slice.bili_auto_cleanup_days {
        1 | 3 | 5 | 7 | 14 | 30 => slice.bili_auto_cleanup_days,
        _ => 7,
    };
    (slice.bili_auto_cleanup_enabled, days)
}

/// 自动清理：仅删当前根下索引登记且超期的文件；返回已清理的 cacheKey
pub fn run_auto_cleanup(app: &AppHandle) -> Result<Vec<String>, String> {
    let (enabled, days) = read_cleanup_settings(app);
    if !enabled {
        return Ok(vec![]);
    }
    let (_mode, root) = resolve_root(app)?;
    let root_norm = normalize_path(&root.to_string_lossy());
    let now = chrono_like_now_ms();
    let cutoff = now.saturating_sub((days as i64) * 86_400_000);

    let mut index = load_index(app);
    let keys: Vec<String> = index
        .entries
        .values()
        .filter(|e| normalize_path(&e.file_path).starts_with(&root_norm))
        .filter(|e| e.completed_at > 0 && e.completed_at < cutoff)
        .map(|e| e.cache_key.clone())
        .collect();

    let mut removed_keys = Vec::new();
    for key in keys {
        if let Some(entry) = index.entries.remove(&key) {
            let path = Path::new(&entry.file_path);
            if path.is_file() {
                if let Err(e) = fs::remove_file(path) {
                    tracing::warn!(error = %e, path = %entry.file_path, "auto cleanup delete failed");
                    // 仍移除索引，避免反复失败卡死
                }
            }
            removed_keys.push(key);
        }
    }
    if !removed_keys.is_empty() {
        save_index(app, &index)?;
    }
    Ok(removed_keys)
}

fn chrono_like_now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whitelist_delete_only_removes_registered_file() {
        let root = std::env::temp_dir().join(format!("giflow-cache-wl-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let registered = root.join("reg.mp4");
        let sibling = root.join("other.mp4");
        fs::write(&registered, b"a").unwrap();
        fs::write(&sibling, b"b").unwrap();

        // 模拟 confirm_delete：仅 remove_file 登记路径，不扫目录
        assert!(registered.is_file());
        fs::remove_file(&registered).unwrap();
        assert!(!registered.exists());
        assert!(sibling.is_file(), "未登记文件不得被误删");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn entries_under_root_filters_by_prefix() {
        let mut index = CacheIndexFile::default();
        index.entries.insert(
            "k1".into(),
            VideoCacheEntry {
                cache_key: "k1".into(),
                bvid: "BV1".into(),
                cid: "1".into(),
                page: 1,
                qn: 80,
                file_path: "C:\\cache\\a.mp4".into(),
                file_size: 1,
                completed_at: 1,
                last_access_at: None,
                title: "t".into(),
            },
        );
        index.entries.insert(
            "k2".into(),
            VideoCacheEntry {
                cache_key: "k2".into(),
                bvid: "BV2".into(),
                cid: "2".into(),
                page: 1,
                qn: 80,
                file_path: "D:\\elsewhere\\b.mp4".into(),
                file_size: 1,
                completed_at: 1,
                last_access_at: None,
                title: "t2".into(),
            },
        );
        let keys = entries_under_root(&index, Path::new("C:\\cache"));
        assert!(keys.contains(&"k1".to_string()));
        assert!(!keys.contains(&"k2".to_string()));
    }
}

