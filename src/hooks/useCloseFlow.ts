/** 统一关窗流程：按 closeBehavior 询问 / 最小化(隐藏窗口，WebView 常驻托盘) / 退出全部 */
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useAppSettingsStore, type CloseBehavior } from "../stores/appSettingsStore";
import type { CloseAction } from "../components/CloseConfirmModal";

async function doMinimize() {
  await invoke("hide_main_window");
}

async function doQuit() {
  await invoke("quit_app_fully");
}

/** 安全订阅：effect 清理时若 listen 尚未 resolve，避免泄漏出「永不卸载」的旧监听器 */
function listenSafe(
  event: string,
  handler: Parameters<typeof listen>[1],
): () => void {
  let cancelled = false;
  let unlisten: UnlistenFn | undefined;
  void listen(event, handler).then((fn) => {
    if (cancelled) {
      fn();
      return;
    }
    unlisten = fn;
  });
  return () => {
    cancelled = true;
    unlisten?.();
  };
}

export function useCloseFlow() {
  const closeBehavior = useAppSettingsStore((s) => s.settings.closeBehavior);
  const updateSettings = useAppSettingsStore((s) => s.updateSettings);
  const [askOpen, setAskOpen] = useState(false);
  // 用 ref 读最新 closeBehavior，避免 requestClose / listen 随设置变更反复重订阅导致旧监听器泄漏
  const closeBehaviorRef = useRef<CloseBehavior>(closeBehavior);
  closeBehaviorRef.current = closeBehavior;

  const runAction = useCallback(async (action: CloseAction) => {
    if (action === "minimize") await doMinimize();
    else await doQuit();
  }, []);

  const requestClose = useCallback(async () => {
    const behavior: CloseBehavior = closeBehaviorRef.current ?? "ask";
    if (behavior === "minimize") {
      setAskOpen(false);
      await doMinimize();
      return;
    }
    if (behavior === "quit") {
      setAskOpen(false);
      await doQuit();
      return;
    }
    setAskOpen(true);
  }, []);

  const onConfirm = useCallback(
    async (action: CloseAction, remember: boolean) => {
      // 先关弹窗再持久化/执行，避免 hide 后弹窗状态残留到下次 show
      setAskOpen(false);
      if (remember) {
        await updateSettings({ closeBehavior: action });
      }
      await runAction(action);
    },
    [runAction, updateSettings],
  );

  useEffect(() => listenSafe("close-requested", () => {
    void requestClose();
  }), [requestClose]);

  // 从托盘恢复时清掉残留确认框（防御性；正常路径不应再出现）
  useEffect(
    () =>
      listenSafe("window-visibility", (e) => {
        const visible = (e.payload as { visible?: boolean } | null)?.visible;
        if (visible) setAskOpen(false);
      }),
    [],
  );

  return {
    askOpen,
    requestClose,
    onConfirm,
    onCancelAsk: () => setAskOpen(false),
  };
}

/** TitleBar / 系统关窗共用：触发与 appWindow.close() 相同的 CloseRequested 路径 */
export async function triggerWindowClose() {
  await getCurrentWindow().close();
}
