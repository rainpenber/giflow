/**
 * 前端日志：输出到 console，并写入 logs/YYYY-MM-DD_gui.log（通过 Tauri 命令）。
 * debug 级仅在 debugMode（设置或 --debug）开启时写入文件；非 Tauri 环境仅 console，不抛错。
 */

import { invoke } from "@tauri-apps/api/core";
import { useAppSettingsStore } from "../stores/appSettingsStore";

type LogLevel = "debug" | "info" | "warn" | "error";

function formatMessage(...args: unknown[]): string {
  if (args.length === 0) return "";
  if (args.length === 1) {
    const a = args[0];
    if (typeof a === "string") return a;
    try {
      return JSON.stringify(a);
    } catch {
      return String(a);
    }
  }
  return args
    .map((a) =>
      typeof a === "object" && a !== null
        ? (() => {
            try {
              return JSON.stringify(a);
            } catch {
              return String(a);
            }
          })()
        : String(a)
    )
    .join(" ");
}

async function sendToBackend(level: LogLevel, message: string): Promise<void> {
  try {
    await invoke("append_frontend_log", { level, message });
  } catch {
    // 非 Tauri 或命令失败时静默忽略
  }
}

function log(level: LogLevel, ...args: unknown[]) {
  const message = formatMessage(...args);
  switch (level) {
    case "debug":
      console.debug(...args);
      break;
    case "info":
      console.info(...args);
      break;
    case "warn":
      console.warn(...args);
      break;
    case "error":
      console.error(...args);
      break;
  }
  if (level === "debug") {
    try {
      if (!useAppSettingsStore.getState().debugMode) return;
    } catch {
      return;
    }
  }
  void sendToBackend(level, message);
}

export const logger = {
  debug: (...args: unknown[]) => log("debug", ...args),
  info: (...args: unknown[]) => log("info", ...args),
  warn: (...args: unknown[]) => log("warn", ...args),
  error: (...args: unknown[]) => log("error", ...args),
};
