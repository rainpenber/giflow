/** Task list: status, progress, pause/resume, open/folder/copy, 显示日志 when failed (FR-010, FR-011, US2, US4) */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faVideo, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useTasksStore, persistTasks, type ConversionTask } from "../stores";
import { invoke } from "@tauri-apps/api/core";
import { copyResultToClipboard } from "../lib/copyResult";

export interface TaskListProps {
  /** When provided, show only these tasks (e.g. filtered by tab); otherwise all tasks */
  tasks?: ConversionTask[];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function taskCardStyle(status: ConversionTask["status"]): { borderColor: string; backgroundColor: string } {
  switch (status) {
    case "running":
      return {
        borderColor: "rgba(34, 197, 94, 0.75)",
        backgroundColor: "rgba(34, 197, 94, 0.08)",
      };
    case "paused":
      return {
        borderColor: "rgba(250, 204, 21, 0.78)",
        backgroundColor: "rgba(250, 204, 21, 0.1)",
      };
    case "failed":
      return {
        borderColor: "rgba(248, 113, 113, 0.78)",
        backgroundColor: "rgba(248, 113, 113, 0.08)",
      };
    default:
      return {
        borderColor: "rgba(148, 163, 184, 0.58)",
        backgroundColor: "var(--button-color)",
      };
  }
}

function canRemoveTask(task: ConversionTask): boolean {
  return task.status === "completed" || task.status === "failed" || task.status === "cancelled";
}

function TaskRow({
  task,
  onPause,
  onResume,
  onRemove,
  showLogTaskId,
  onToggleLog,
}: {
  task: ConversionTask;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
  onRemove?: (id: string) => void;
  showLogTaskId: string | null;
  onToggleLog: (id: string) => void;
}) {
  const { t } = useTranslation();
  const cardStyle = taskCardStyle(task.status);
  const removeEnabled = canRemoveTask(task);

  const handleOpen = () => {
    if (task.resultPath)
      invoke("open_path", { path: task.resultPath, kind: "file" });
  };
  const handleOpenFolder = () => {
    if (task.resultPath) {
      const dir = task.resultPath.replace(/[/\\][^/\\]+$/, "");
      invoke("open_path", { path: dir || task.resultPath, kind: "folder" });
    }
  };
  const handleCopy = () => {
    if (task.resultPath) void copyResultToClipboard(task.resultPath);
  };
  const isWebp =
    task.params.outputFormat === "webp" ||
    (task.resultPath?.toLowerCase().endsWith(".webp") ?? false);

  return (
    <li
      className="group flex flex-col gap-1 rounded-lg border p-2 transition-colors"
      style={cardStyle}
    >
      <div className="flex items-center gap-2">
        <div className="h-10 w-16 shrink-0 overflow-hidden rounded" style={{ backgroundColor: "var(--button-color)" }}>
          {task.thumbnailUrl ? (
            <img src={task.thumbnailUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs desc">
              <FontAwesomeIcon icon={faVideo} style={{ color: "var(--desc-color)" }} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" style={{ color: "var(--content-color)" }}>{task.displayName}</p>
          <p className="desc text-xs">{formatSize(task.fileSize)}</p>
        </div>
        <div className="ml-1 flex shrink-0 items-center gap-1">
          <span className="desc flex shrink-0 items-center gap-1.5 text-xs">
            {(task.status === "running" || task.status === "paused") && (
              <FontAwesomeIcon icon={faSpinner} className="animate-spin" aria-hidden />
            )}
            {task.status === "cancelled"
              ? t("queue.statusCancelled")
              : task.progressMessage || task.status}
          </span>
          {removeEnabled && onRemove && (
            <button
              type="button"
              onClick={() => onRemove(task.id)}
              className="rounded p-1 opacity-0 transition group-hover:opacity-100"
              style={{ color: "var(--content-color)" }}
              aria-label={t("queue.remove")}
              title={t("queue.remove")}
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
          )}
        </div>
      </div>
      {(task.status === "running" || task.status === "paused") && (
        <div className="flex items-center gap-2">
          <div className="h-2 min-w-[80px] flex-1 overflow-hidden rounded-full" style={{ backgroundColor: "var(--button-color)" }}>
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${task.progressPercent}%`, backgroundColor: "var(--primary-color)" }}
            />
          </div>
          <span className="desc shrink-0 tabular-nums text-xs">
            {Math.round(task.progressPercent)}%
          </span>
          {task.status === "running" && onPause && (
            <button
              type="button"
              onClick={() => onPause(task.id)}
              disabled={isWebp}
              title={isWebp ? t("queue.pauseUnavailableForWebp") : undefined}
              className="shrink-0 rounded border px-2 py-0.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("queue.pause")}
            </button>
          )}
          {task.status === "paused" && onResume && (
            <button type="button" onClick={() => onResume(task.id)} className="shrink-0 rounded border px-2 py-0.5 text-xs">
              {t("queue.resume")}
            </button>
          )}
        </div>
      )}
      {task.status === "completed" && (
        <div className="flex gap-2">
          <button type="button" onClick={handleOpen} className="primary-color rounded px-2 py-1 text-xs">
            {t("queue.open")}
          </button>
          <button type="button" onClick={handleOpenFolder} className="rounded border px-2 py-1 text-xs">
            {t("queue.openFolderShort")}
          </button>
          <button type="button" onClick={handleCopy} className="rounded border px-2 py-1 text-xs">
            {t("queue.copy")}
          </button>
        </div>
      )}
      {task.status === "failed" && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => onToggleLog(task.id)}
            className="self-start rounded border px-2 py-0.5 text-xs"
          >
            {showLogTaskId === task.id ? t("queue.hideLog") : t("queue.viewLog")}
          </button>
          {showLogTaskId === task.id && (
            <pre className="text max-h-32 overflow-auto rounded p-2 text-xs" style={{ backgroundColor: "var(--block-color)", color: "var(--content-color)" }}>
              {task.errorLog || t("queue.conversionFailed")}
            </pre>
          )}
        </div>
      )}
      {task.status === "cancelled" && (
        <p className="desc text-xs">{t("queue.statusCancelled")}</p>
      )}
    </li>
  );
}

export default function TaskList({ tasks: tasksProp }: TaskListProps = {}) {
  const storeTasks = useTasksStore((s) => s.tasks);
  const removeTask = useTasksStore((s) => s.removeTask);
  const tasks = tasksProp ?? storeTasks;
  const [showLogTaskId, setShowLogTaskId] = useState<string | null>(null);

  const handleToggleLog = (id: string) => {
    setShowLogTaskId((prev) => (prev === id ? null : id));
  };

  const handlePause = async (taskId: string) => {
    try {
      await invoke("pause_task", { taskId });
    } catch (e) {
      console.error("pause_task failed", e);
    }
  };
  const handleResume = async (taskId: string) => {
    try {
      await invoke("resume_task", { taskId });
    } catch (e) {
      console.error("resume_task failed", e);
    }
  };
  const handleRemove = (taskId: string) => {
    removeTask(taskId);
    if (showLogTaskId === taskId) setShowLogTaskId(null);
    void persistTasks();
  };

  const { t } = useTranslation();
  if (tasks.length === 0) {
    return (
      <p className="desc p-4 text-sm">{t("queue.noTasks")}</p>
    );
  }

  return (
    <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pr-1">
      {tasks.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          onPause={handlePause}
          onResume={handleResume}
          onRemove={handleRemove}
          showLogTaskId={showLogTaskId}
          onToggleLog={handleToggleLog}
        />
      ))}
    </ul>
  );
}
