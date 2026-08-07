/** 深链导入：导航下载页、完成后自动转换、全局画质降级弹窗 */
import { useEffect, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { useCurrentPageStore } from "../stores";
import QualityDowngradeModal from "./QualityDowngradeModal";
import { useDownloadEvents } from "../hooks/useDownloadEvents";
import { addPendingFromLocalVideo } from "../lib/addPendingFromLocalVideo";

export default function DeepLinkBridge() {
  useDownloadEvents(true);
  const setPage = useCurrentPageStore((s) => s.setPage);
  const [deniedTaskId, setDeniedTaskId] = useState<string | null>(null);
  const [deniedDetail, setDeniedDetail] = useState<string | null>(null);

  useEffect(() => {
    const unsubs: UnlistenFn[] = [];
    let cancelled = false;
    const importedTaskIds = new Set<string>();

    (async () => {
      const u1 = await listen("deep-link-import", () => {
        setPage("download");
      });
      const u2 = await listen<{
        taskId: string;
        localPath: string;
        pendingIn?: number | null;
        pendingOut?: number | null;
        displayName?: string;
        effectiveQn?: number | null;
      }>("download-completed", (e) => {
        const pin = e.payload.pendingIn;
        const pout = e.payload.pendingOut;
        if (pin == null || pout == null || !(pout > pin) || !e.payload.localPath) {
          return;
        }
        if (importedTaskIds.has(e.payload.taskId)) return;
        importedTaskIds.add(e.payload.taskId);
        void addPendingFromLocalVideo({
          sourcePath: e.payload.localPath,
          displayName: e.payload.displayName ?? e.payload.taskId,
          inPointSeconds: pin,
          outPointSeconds: pout,
          fromNetwork: true,
          sourceQn: e.payload.effectiveQn ?? null,
        }).then(() => setPage("convert"));
      });
      const u3 = await listen<{ error?: string }>("deep-link-error", (e) => {
        const msg = e.payload?.error ?? "unknown";
        console.warn("deep-link-error", e.payload);
        window.dispatchEvent(
          new CustomEvent("giflow-toast", { detail: `深链导入失败：${msg}` }),
        );
      });
      if (cancelled) {
        u1();
        u2();
        u3();
        return;
      }
      unsubs.push(u1, u2, u3);
    })();

    const onDenied = (ev: Event) => {
      const detail = (ev as CustomEvent<{ taskId?: string; errorLog?: string } | string>).detail;
      if (typeof detail === "string") {
        setDeniedTaskId(detail);
        setDeniedDetail(null);
        return;
      }
      if (detail?.taskId) {
        setDeniedTaskId(detail.taskId);
        setDeniedDetail(detail.errorLog ?? null);
      }
    };
    window.addEventListener("giflow-quality-denied", onDenied);

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
      window.removeEventListener("giflow-quality-denied", onDenied);
    };
  }, [setPage]);

  return (
    <QualityDowngradeModal
      open={!!deniedTaskId}
      taskId={deniedTaskId}
      detail={deniedDetail}
      onCancel={() => {
        setDeniedTaskId(null);
        setDeniedDetail(null);
      }}
      onAccept={(taskId) => {
        void invoke("bili_download_accept_downgrade", { payload: { taskId } })
          .catch(console.error)
          .finally(() => {
            setDeniedTaskId(null);
            setDeniedDetail(null);
          });
      }}
    />
  );
}
