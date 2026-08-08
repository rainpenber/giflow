/** 应用设置 (持久化 language, theme, debug, defaultOutputFormat, closeBehavior, …) — 与后端 AppSettings 端口对齐 */
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { ConversionParams, OutputFormat } from "../types";

export type CloseBehavior = "ask" | "minimize" | "quit";
export type OutputMode = ConversionParams["outputMode"];

export interface AppSettings {
  language: "system" | "zh" | "en";
  theme: "light" | "dark" | "system";
  debug: boolean;
  confettiOnComplete: boolean;
  defaultOutputFormat: OutputFormat;
  defaultOutputMode: OutputMode;
  defaultCustomOutputDir: string | null;
  ffmpegPath?: string;
  gifskiPath?: string;
  biliAutoCleanupEnabled: boolean;
  biliAutoCleanupDays: number;
  biliCacheLocationMode: "appData" | "besideExe" | "custom";
  biliCacheCustomPath?: string | null;
  closeBehavior: CloseBehavior;
  /** Windows 11 Mica / Windows 10 Acrylic 毛玻璃；默认关闭以降低常驻内存/合成开销 */
  windowEffectEnabled: boolean;
}

/** 后端返回的 JSON 字段为 camelCase；debugMode = cli_debug || settings.debug */
export interface AppSettingsPayload {
  language?: string;
  theme?: string;
  debug?: boolean;
  debugMode?: boolean;
  confettiOnComplete?: boolean;
  defaultOutputFormat?: string;
  defaultOutputMode?: string;
  defaultCustomOutputDir?: string | null;
  ffmpegPath?: string | null;
  gifskiPath?: string | null;
  biliAutoCleanupEnabled?: boolean;
  biliAutoCleanupDays?: number;
  biliCacheLocationMode?: string;
  biliCacheCustomPath?: string | null;
  closeBehavior?: string;
  windowEffectEnabled?: boolean;
}

export const defaultAppSettings: AppSettings = {
  language: "system",
  theme: "system",
  debug: false,
  confettiOnComplete: true,
  defaultOutputFormat: "gif",
  defaultOutputMode: "sourceDir",
  defaultCustomOutputDir: null,
  biliAutoCleanupEnabled: false,
  biliAutoCleanupDays: 7,
  biliCacheLocationMode: "appData",
  biliCacheCustomPath: null,
  closeBehavior: "ask",
  windowEffectEnabled: false,
};

function normalizeOutputFormat(v: string | undefined): OutputFormat {
  return v === "webp" ? "webp" : "gif";
}

function normalizeOutputMode(v: string | undefined): OutputMode {
  if (v === "sourceDir" || v === "customDir" || v === "downloadsDir") return v;
  return "sourceDir";
}

function normalizeLanguage(v: string | undefined): AppSettings["language"] {
  if (v === "system" || v === "en" || v === "zh") return v;
  if (v === "other") return "en";
  return "system";
}

function normalizeTheme(v: string | undefined): "light" | "dark" | "system" {
  if (v === "light" || v === "dark" || v === "system") return v;
  return "system";
}

function normalizeCacheLocationMode(
  v: string | undefined,
): AppSettings["biliCacheLocationMode"] {
  if (v === "appData" || v === "besideExe" || v === "custom") return v;
  return "appData";
}

function normalizeCleanupDays(v: number | undefined): number {
  const allowed = [1, 3, 5, 7, 14, 30];
  if (v !== undefined && allowed.includes(v)) return v;
  return 7;
}

function normalizeCloseBehavior(v: string | undefined): CloseBehavior {
  if (v === "ask" || v === "minimize" || v === "quit") return v;
  return "ask";
}

function payloadToSettings(p: AppSettingsPayload | null): AppSettings {
  if (!p) return defaultAppSettings;
  return {
    language: normalizeLanguage(p.language),
    theme: normalizeTheme(p.theme),
    debug: p.debug ?? false,
    confettiOnComplete: p.confettiOnComplete ?? true,
    defaultOutputFormat: normalizeOutputFormat(p.defaultOutputFormat),
    defaultOutputMode: normalizeOutputMode(p.defaultOutputMode),
    defaultCustomOutputDir: p.defaultCustomOutputDir ?? null,
    ffmpegPath: p.ffmpegPath ?? undefined,
    gifskiPath: p.gifskiPath ?? undefined,
    biliAutoCleanupEnabled: p.biliAutoCleanupEnabled ?? false,
    biliAutoCleanupDays: normalizeCleanupDays(p.biliAutoCleanupDays),
    biliCacheLocationMode: normalizeCacheLocationMode(p.biliCacheLocationMode),
    biliCacheCustomPath: p.biliCacheCustomPath ?? null,
    closeBehavior: normalizeCloseBehavior(p.closeBehavior),
    windowEffectEnabled: p.windowEffectEnabled ?? false,
  };
}

function getNavigatorLanguage(): string {
  if (typeof navigator === "undefined") return "";
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages[0] ?? "";
  }
  return navigator.language ?? "";
}

export function detectSystemLanguage(): "zh" | "en" {
  const raw = getNavigatorLanguage().toLowerCase();
  if (raw.startsWith("zh")) return "zh";
  if (raw.startsWith("en")) return "en";
  return "en";
}

export function resolveLanguage(setting: AppSettings["language"]): "zh" | "en" {
  if (setting === "zh" || setting === "en") return setting;
  return detectSystemLanguage();
}

interface AppSettingsState {
  settings: AppSettings;
  /** 当前是否为调试模式（cli --debug 或 settings.debug），供 logger 决定是否写入 debug 级 */
  debugMode: boolean;
  loaded: boolean;
  loadSettings: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export const useAppSettingsStore = create<AppSettingsState>((set, get) => ({
  settings: defaultAppSettings,
  debugMode: false,
  loaded: false,

  loadSettings: async () => {
    try {
      const p = await invoke<AppSettingsPayload>("get_app_settings");
      set({
        settings: payloadToSettings(p),
        debugMode: p?.debugMode ?? false,
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  updateSettings: async (patch) => {
    const prev = get().settings;
    const next: AppSettings = { ...prev, ...patch };
    set({ settings: next });
    const args: Record<string, unknown> = {};
    if (patch.language !== undefined) args.language = patch.language;
    if (patch.theme !== undefined) args.theme = patch.theme;
    if (patch.debug !== undefined) args.debug = patch.debug;
    if (patch.confettiOnComplete !== undefined) args.confettiOnComplete = patch.confettiOnComplete;
    if (patch.defaultOutputFormat !== undefined) args.defaultOutputFormat = patch.defaultOutputFormat;
    if (patch.defaultOutputMode !== undefined) args.defaultOutputMode = patch.defaultOutputMode;
    if (patch.defaultCustomOutputDir !== undefined) {
      // 空串表示清除；JSON null 在 Rust Option 里会当成「未传」而保留旧值
      args.defaultCustomOutputDir = patch.defaultCustomOutputDir ?? "";
    }
    if (patch.ffmpegPath !== undefined) args.ffmpegPath = patch.ffmpegPath ?? null;
    if (patch.gifskiPath !== undefined) args.gifskiPath = patch.gifskiPath ?? null;
    if (patch.biliAutoCleanupEnabled !== undefined) {
      args.biliAutoCleanupEnabled = patch.biliAutoCleanupEnabled;
    }
    if (patch.biliAutoCleanupDays !== undefined) {
      args.biliAutoCleanupDays = patch.biliAutoCleanupDays;
    }
    if (patch.biliCacheLocationMode !== undefined) {
      args.biliCacheLocationMode = patch.biliCacheLocationMode;
    }
    if (patch.biliCacheCustomPath !== undefined) {
      args.biliCacheCustomPath = patch.biliCacheCustomPath ?? null;
    }
    if (patch.closeBehavior !== undefined) args.closeBehavior = patch.closeBehavior;
    if (patch.windowEffectEnabled !== undefined) {
      args.windowEffectEnabled = patch.windowEffectEnabled;
    }
    try {
      await invoke("set_app_settings", { payload: args });
      await get().loadSettings();
    } catch (e) {
      console.error("set_app_settings failed", e);
      set({ settings: prev });
    }
  },
}));
