/** 下载 / 深链事件监听 */
import { useEffect } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useDownloadTasksStore } from "../stores/downloadTasksStore";
import type { DownloadTaskStatus } from "../types/bili";

export function useDownloadEvents(enabled = true) {
  const patch = useDownloadTasksStore((s) => s.patchTask);
  const load = useDownloadTasksStore((s) => s.loadFromBackend);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const unsubs: UnlistenFn[] = [];
    let cancelled = false;

    (async () => {
      const u1 = await listen<{
        taskId: string;
        progressPercent: number;
        progressMessage: string;
        status?: DownloadTaskStatus;
      }>("download-progress", (e) => {
        patch(e.payload.taskId, {
          progressPercent: e.payload.progressPercent,
          progressMessage: e.payload.progressMessage,
          ...(e.payload.status ? { status: e.payload.status } : {}),
        });
      });
      const u2 = await listen<{ taskId: string; status: DownloadTaskStatus }>(
        "download-status",
        () => {
          void load();
        },
      );
      const u3 = await listen("download-completed", () => {
        void load();
      });
      const u4 = await listen<{
        taskId: string;
        errorLog?: string;
        qualityDenied?: boolean;
      }>("download-failed", (e) => {
        void load();
        if (e.payload.qualityDenied) {
          window.dispatchEvent(
            new CustomEvent("giflow-quality-denied", {
              detail: {
                taskId: e.payload.taskId,
                errorLog: e.payload.errorLog,
              },
            }),
          );
        }
      });
      if (cancelled) {
        u1();
        u2();
        u3();
        u4();
        return;
      }
      unsubs.push(u1, u2, u3, u4);
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [enabled, load, patch]);
}
