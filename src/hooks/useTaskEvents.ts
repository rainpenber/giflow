/** Subscribe to task-progress, task-completed, task-failed (SC-005); 批次全部结束时打开完成模态框 (T030) */
import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import i18n from "../i18n";
import { useTasksStore, persistTasks } from "../stores";
import { logger } from "../lib/logger";

const KNOWN_PHASES = new Set([
  "preparing",
  "extracting",
  "composing",
  "encoding",
  "finalizing",
  "done",
]);

function phaseMessage(
  phase?: string,
  fallback?: string,
  frameCurrent?: number,
  frameTotal?: number
): string | undefined {
  if (
    phase === "encoding" &&
    frameCurrent != null &&
    frameTotal != null &&
    frameTotal > 0
  ) {
    return i18n.t("queue.phase.encodingFrames", {
      current: frameCurrent,
      total: frameTotal,
    });
  }
  if (phase && KNOWN_PHASES.has(phase)) {
    return i18n.t(`queue.phase.${phase}`);
  }
  return fallback;
}

function tryOpenCompletionModal() {
  const state = useTasksStore.getState();
  const { lastBatchTaskIds, tasks, openCompletionModal } = state;
  if (lastBatchTaskIds.length === 0) return;
  const batchTasks = tasks.filter((t) => lastBatchTaskIds.includes(t.id));
  // 批次任务尚未全部入 store 时不要误判（[].every === true）
  if (batchTasks.length === 0 || batchTasks.length !== lastBatchTaskIds.length) return;
  const allEnded = batchTasks.every(
    (t) => t.status === "completed" || t.status === "failed"
  );
  if (!allEnded) return;
  const first = batchTasks.find((t) => t.status === "completed" && t.resultPath);
  openCompletionModal(first?.resultPath ?? null, lastBatchTaskIds.length);
}

export function useTaskEvents() {
  const updateTask = useTasksStore((s) => s.updateTask);

  useEffect(() => {
    const unlistenProgress = listen<{
      taskId: string;
      progressPercent: number;
      progressMessage: string;
      phase?: string;
      frameCurrent?: number;
      frameTotal?: number;
    }>("task-progress", (e) => {
      updateTask(e.payload.taskId, {
        progressPercent: e.payload.progressPercent,
        progressMessage:
          phaseMessage(
            e.payload.phase,
            e.payload.progressMessage,
            e.payload.frameCurrent,
            e.payload.frameTotal
          ) ?? e.payload.progressMessage,
      });
      void persistTasks();
    });

    const unlistenCompleted = listen<{
      taskId: string;
      resultPath: string;
    }>("task-completed", (e) => {
      logger.info("task-completed", e.payload.taskId, e.payload.resultPath);
      updateTask(e.payload.taskId, {
        status: "completed",
        progressPercent: 100,
        progressMessage: i18n.t("queue.phase.done"),
        resultPath: e.payload.resultPath,
      });
      void persistTasks();
      setTimeout(tryOpenCompletionModal, 0);
    });

    const unlistenFailed = listen<{
      taskId: string;
      errorLog: string;
    }>("task-failed", (e) => {
      logger.error("task-failed", e.payload.taskId, e.payload.errorLog);
      updateTask(e.payload.taskId, {
        status: "failed",
        progressMessage: e.payload.errorLog,
        errorLog: e.payload.errorLog,
      });
      void persistTasks();
      setTimeout(tryOpenCompletionModal, 0);
    });

    const unlistenPaused = listen<{ taskId: string }>("task-paused", (e) => {
      updateTask(e.payload.taskId, { status: "paused" });
      void persistTasks();
    });

    const unlistenResumed = listen<{ taskId: string }>("task-resumed", (e) => {
      updateTask(e.payload.taskId, { status: "running" });
      void persistTasks();
    });

    return () => {
      unlistenProgress.then((fn) => fn());
      unlistenCompleted.then((fn) => fn());
      unlistenFailed.then((fn) => fn());
      unlistenPaused.then((fn) => fn());
      unlistenResumed.then((fn) => fn());
    };
  }, [updateTask]);
}
