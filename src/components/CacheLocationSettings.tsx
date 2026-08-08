/** B 站缓存目录三选一、自动清理、清理全部 — US4 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { useAppSettingsStore } from "../stores";
import type { CacheDeletePreview, CacheLocationMode } from "../types/bili";
import Toggle from "./Toggle";
import Dropdown from "./Dropdown";
import CacheRelocateModal, { type RelocatePolicy } from "./CacheRelocateModal";
import CacheDeleteConfirmModal from "./CacheDeleteConfirmModal";

interface RootInfo {
  mode: CacheLocationMode;
  rootPath: string;
}

export default function CacheLocationSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings, loadSettings } = useAppSettingsStore();
  const [root, setRoot] = useState<RootInfo | null>(null);
  const [draftMode, setDraftMode] = useState<CacheLocationMode>(settings.biliCacheLocationMode);
  const [draftCustom, setDraftCustom] = useState(settings.biliCacheCustomPath ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [relocateOpen, setRelocateOpen] = useState(false);
  const [deletePreview, setDeletePreview] = useState<CacheDeletePreview | null>(null);

  const refreshRoot = useCallback(async () => {
    try {
      const r = await invoke<RootInfo>("bili_cache_resolve_root");
      setRoot(r);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    setDraftMode(settings.biliCacheLocationMode);
    setDraftCustom(settings.biliCacheCustomPath ?? "");
  }, [settings.biliCacheLocationMode, settings.biliCacheCustomPath]);

  useEffect(() => {
    void refreshRoot();
  }, [refreshRoot, settings.biliCacheLocationMode, settings.biliCacheCustomPath]);

  const dayOptions = [1, 3, 5, 7, 14, 30].map((d) => ({
    id: String(d),
    label: String(d),
  }));

  const applyLocation = async (policy?: RelocatePolicy) => {
    setBusy(true);
    setError(null);
    try {
      await invoke("bili_cache_set_location", {
        payload: {
          mode: draftMode,
          customPath: draftMode === "custom" ? draftCustom.trim() || null : null,
          relocatePolicy: policy ?? null,
        },
      });
      await loadSettings();
      await refreshRoot();
      setRelocateOpen(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const requestSaveLocation = () => {
    const sameMode = draftMode === settings.biliCacheLocationMode;
    const sameCustom =
      (draftCustom.trim() || "") === (settings.biliCacheCustomPath ?? "").trim();
    if (sameMode && (draftMode !== "custom" || sameCustom)) {
      void applyLocation();
      return;
    }
    setRelocateOpen(true);
  };

  const askClearAll = async () => {
    setError(null);
    try {
      const preview = await invoke<CacheDeletePreview>("bili_cache_preview_delete", {
        payload: { scope: "all" },
      });
      setDeletePreview(preview);
    } catch (e) {
      setError(String(e));
    }
  };

  const confirmClearAll = async () => {
    if (!deletePreview) return;
    setBusy(true);
    try {
      await invoke("bili_cache_confirm_delete", {
        payload: {
          scope: "all",
          expectedTotalCount: deletePreview.totalCount,
        },
      });
      setDeletePreview(null);
      await refreshRoot();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const pickFolder = async () => {
    try {
      const result = await invoke<{ path: string | null }>("select_output_dir", {});
      if (result.path) {
        setDraftMode("custom");
        setDraftCustom(result.path);
      }
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border p-4"
      style={{ borderColor: "var(--split-color)" }}
    >
      <h3 className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
        {t("bili.cacheLocation")}
      </h3>
      {root ? (
        <p className="break-all text-xs desc">
          {t("bili.currentCachePath")}: {root.rootPath}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {(
          [
            ["appData", "bili.cacheLocationAppData"],
            ["besideExe", "bili.cacheLocationBesideExe"],
            ["custom", "bili.cacheLocationCustom"],
          ] as const
        ).map(([mode, key]) => (
          <label key={mode} className="flex items-center gap-2 text-sm" style={{ color: "var(--content-color)" }}>
            <input
              type="radio"
              name="bili-cache-mode"
              checked={draftMode === mode}
              onChange={() => setDraftMode(mode)}
            />
            {t(key)}
          </label>
        ))}
        <button
          type="button"
          disabled={busy}
          className="rounded-lg border px-3 py-1.5 text-sm"
          style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
          onClick={requestSaveLocation}
        >
          {t("bili.saveCacheLocation")}
        </button>
      </div>

      {draftMode === "custom" ? (
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            className="min-w-[12rem] flex-1"
            value={draftCustom}
            onChange={(e) => setDraftCustom(e.target.value)}
            placeholder={t("bili.cacheLocationCustom")}
          />
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => void pickFolder()}
          >
            …
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-3">
          <div onClick={(e) => e.stopPropagation()}>
            <Toggle
              checked={settings.biliAutoCleanupEnabled}
              onChange={(v) => void updateSettings({ biliAutoCleanupEnabled: v })}
              aria-label={t("bili.autoCleanup")}
            />
          </div>
          <span className="font-medium" style={{ color: "var(--content-color)" }}>
            {t("bili.autoCleanup")}
          </span>
        </div>
        {settings.biliAutoCleanupEnabled ? (
          <div className="flex items-center gap-2">
            <span className="text-sm desc">{t("bili.autoCleanupDays")}</span>
            <Dropdown
              value={String(settings.biliAutoCleanupDays)}
              options={dayOptions}
              onChange={(v) => void updateSettings({ biliAutoCleanupDays: Number(v) })}
              className="max-w-28"
            />
          </div>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="rounded-lg border px-3 py-1.5 text-sm"
          style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
          onClick={() => void askClearAll()}
        >
          {t("bili.clearAllCache")}
        </button>
      </div>

      {error ? (
        <p className="text-xs" style={{ color: "var(--danger-color, #c44)" }}>
          {error}
        </p>
      ) : null}

      <CacheRelocateModal
        open={relocateOpen}
        busy={busy}
        onCancel={() => setRelocateOpen(false)}
        onPick={(policy) => void applyLocation(policy)}
      />
      <CacheDeleteConfirmModal
        open={!!deletePreview}
        preview={deletePreview}
        busy={busy}
        onCancel={() => setDeletePreview(null)}
        onConfirm={() => void confirmClearAll()}
      />
    </section>
  );
}
