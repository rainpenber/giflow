import { hasGmStorageAsync, hasGmStorageSync } from "./platform";

const PREFIX = "giflow-bili:";

function readLocal<T>(key: string, def: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw != null) return JSON.parse(raw) as T;
  } catch {
    /* ignore */
  }
  return def;
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function storageGet<T>(key: string, def: T): T {
  if (hasGmStorageSync()) {
    try {
      const v = GM_getValue(key, def);
      if (v !== undefined && v !== null) return v as T;
    } catch {
      /* fallthrough */
    }
  }
  return readLocal(key, def);
}

export async function storageSet(key: string, value: unknown): Promise<void> {
  if (hasGmStorageSync()) {
    try {
      GM_setValue(key, value);
    } catch {
      /* fallthrough */
    }
  }
  if (hasGmStorageAsync()) {
    try {
      await GM!.setValue!(key, value);
    } catch {
      /* ignore */
    }
  }
  writeLocal(key, value);
}

export function registerMenu(label: string, fn: () => void): void {
  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand(label, fn);
  }
}
