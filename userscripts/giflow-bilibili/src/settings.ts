import { storageGet, storageSet } from "./storage";

export interface HotkeyBinding {
  code: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

export type ThemeMode = "system" | "light" | "dark";

/** 画质：auto = 交给 Giflow 选最大可用；数字 = 固定 qn */
export type QnChoice = "auto" | number;

export interface ScriptSettings {
  hotkey: HotkeyBinding;
  defaultQn: QnChoice;
  showGear: boolean;
  theme: ThemeMode;
}

export const DEFAULT_SETTINGS: ScriptSettings = {
  hotkey: { code: "KeyG", ctrl: false, alt: false, shift: false, meta: false },
  defaultQn: "auto",
  showGear: true,
  theme: "system",
};

export const QN_OPTIONS: { value: QnChoice; label: string }[] = [
  { value: "auto", label: "自动" },
  { value: 16, label: "360P" },
  { value: 32, label: "480P" },
  { value: 64, label: "720P" },
  { value: 80, label: "1080P" },
  { value: 112, label: "1080P+" },
  { value: 116, label: "1080P60" },
  { value: 120, label: "4K" },
  { value: 125, label: "HDR" },
  { value: 126, label: "杜比视界" },
  { value: 127, label: "8K" },
];

const KEY = "settings";
const SETTINGS_VERSION = 2;

export function parseQnChoice(raw: unknown): QnChoice {
  if (typeof raw === "string" && raw.toLowerCase() === "auto") return "auto";
  if (raw === "auto") return "auto";
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw)) {
    const n = Number(raw);
    if (n > 0) return n;
  }
  return DEFAULT_SETTINGS.defaultQn;
}

export function qnChoiceLabel(qn: QnChoice): string {
  return QN_OPTIONS.find((o) => o.value === qn)?.label ?? (qn === "auto" ? "自动" : `画质 ${qn}`);
}

export function qnChoiceToParam(qn: QnChoice): string {
  return qn === "auto" ? "auto" : String(qn);
}

export function loadSettings(): ScriptSettings {
  const raw = storageGet<
    Partial<ScriptSettings> & { defaultQn?: unknown; settingsVersion?: number }
  >(KEY, {});
  const theme =
    raw.theme === "light" || raw.theme === "dark" || raw.theme === "system"
      ? raw.theme
      : DEFAULT_SETTINGS.theme;
  const ver = typeof raw.settingsVersion === "number" ? raw.settingsVersion : 1;
  // v2：默认画质改为「自动」，避免旧版写死 qn=80 导致无权档失败
  const needsMigrate = ver < 2;
  const defaultQn = needsMigrate
    ? "auto"
    : parseQnChoice(raw.defaultQn ?? DEFAULT_SETTINGS.defaultQn);
  const settings: ScriptSettings = {
    ...DEFAULT_SETTINGS,
    ...raw,
    theme,
    hotkey: { ...DEFAULT_SETTINGS.hotkey, ...(raw.hotkey ?? {}) },
    defaultQn,
  };
  // 迁移后立刻持久化，避免每次 load 都强制回 auto
  if (needsMigrate) {
    void storageSet(KEY, { ...settings, settingsVersion: SETTINGS_VERSION });
  }
  return settings;
}

export async function saveSettings(patch: Partial<ScriptSettings>): Promise<ScriptSettings> {
  const prev = loadSettings();
  const next: ScriptSettings = {
    ...prev,
    ...patch,
    hotkey: patch.hotkey ? { ...prev.hotkey, ...patch.hotkey } : prev.hotkey,
    defaultQn: patch.defaultQn !== undefined ? parseQnChoice(patch.defaultQn) : prev.defaultQn,
  };
  await storageSet(KEY, { ...next, settingsVersion: SETTINGS_VERSION });
  return next;
}

export function formatHotkey(b: HotkeyBinding): string {
  const parts: string[] = [];
  if (b.ctrl) parts.push("Ctrl");
  if (b.alt) parts.push("Alt");
  if (b.shift) parts.push("Shift");
  if (b.meta) parts.push("Meta");
  parts.push(b.code.startsWith("Key") ? b.code.slice(3) : b.code);
  return parts.join("+");
}

export function matchHotkey(e: KeyboardEvent, b: HotkeyBinding): boolean {
  return (
    e.code === b.code &&
    e.ctrlKey === b.ctrl &&
    e.altKey === b.alt &&
    e.shiftKey === b.shift &&
    e.metaKey === b.meta
  );
}
