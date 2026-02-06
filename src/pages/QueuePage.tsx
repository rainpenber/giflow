/** Queue page: task list, tab filters, pause/resume, clear ended, completion modal (FR-010, US2, US4) */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import TaskList from "../components/TaskList";
import CompletionModal from "../components/CompletionModal";
import { useTaskEvents } from "../hooks/useTaskEvents";
import { useTasksStore, persistTasks, type ConversionTask } from "../stores";

type QueueTab = "all" | "running" | "ended";

function filterTasksByTab(tasks: ConversionTask[], tab: QueueTab): ConversionTask[] {
  if (tab === "all") return tasks;
  if (tab === "running") return tasks.filter((t) => t.status === "running" || t.status === "paused");
  if (tab === "ended") return tasks.filter((t) => t.status === "completed" || t.status === "failed" || t.status === "cancelled");
  return tasks;
}

export default function QueuePage() {
  const { t } = useTranslation();
  useTaskEvents();
  const [tab, setTab] = useState<QueueTab>("all");
  const tasks = useTasksStore((s) => s.tasks);
  const lastBatchTaskIds = useTasksStore((s) => s.lastBatchTaskIds);
  const clearCompleted = useTasksStore((s) => s.clearCompleted);
  const completionModal = useTasksStore((s) => s.completionModal);
  const closeCompletionModal = useTasksStore((s) => s.closeCompletionModal);
  const trackedBatchRef = useRef<string>("");
  const sortedTasks = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
        return b.updatedAt - a.updatedAt;
      }),
    [tasks]
  );
  const filtered = useMemo(() => filterTasksByTab(sortedTasks, tab), [sortedTasks, tab]);

  const TABS: { key: QueueTab; label: string }[] = [
    { key: "all", label: t("queue.tabAll") },
    { key: "running", label: t("queue.tabRunning") },
    { key: "ended", label: t("queue.tabEnded") },
  ];

  const handleShowInQueue = () => {
    closeCompletionModal();
    setTab("ended");
  };

  useEffect(() => {
    if (lastBatchTaskIds.length === 0) return;
    const batchKey = lastBatchTaskIds.join("|");
    if (!batchKey || trackedBatchRef.current === batchKey) return;
    trackedBatchRef.current = batchKey;
    setTab("running");
  }, [lastBatchTaskIds]);

  useEffect(() => {
    const tracked = trackedBatchRef.current;
    if (!tracked) return;
    const trackedIds = tracked.split("|").filter(Boolean);
    if (trackedIds.length === 0) return;

    const idSet = new Set(trackedIds);
    const batchTasks = tasks.filter((task) => idSet.has(task.id));
    if (batchTasks.length === 0) return;

    const hasActiveTask = batchTasks.some((task) => task.status === "running" || task.status === "paused");
    if (hasActiveTask) return;

    const allSucceeded = batchTasks.every((task) => task.status === "completed");
    if (allSucceeded) {
      setTab("ended");
    }
    trackedBatchRef.current = "";
  }, [tasks]);

  const handlePauseAll = async () => {
    try {
      await invoke("pause_all_tasks", {});
    } catch (e) {
      console.error("pause_all_tasks failed", e);
    }
  };
  const handleResumeAll = async () => {
    try {
      await invoke("resume_all_tasks", {});
    } catch (e) {
      console.error("resume_all_tasks failed", e);
    }
  };
  const handleClearEnded = () => {
    clearCompleted();
    void persistTasks();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden p-4" style={{ maxHeight: "550px" }}>
      <h2 className="mb-4 text-lg font-semibold" style={{ color: "var(--content-color)" }}>{t("queue.title")}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded border px-3 py-1.5 text-sm ${tab === key ? "primary-color border-transparent" : ""}`}
          >
            {label}
          </button>
        ))}
        <span className="desc ml-2 text-xs">
          {tab === "all" && t("queue.itemsCount", { count: tasks.length })}
          {tab !== "all" && t("queue.itemsFiltered", { count: filtered.length })}
        </span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={handlePauseAll} className="rounded border px-2 py-1 text-xs">
            {t("queue.pauseAll")}
          </button>
          <button type="button" onClick={handleResumeAll} className="rounded border px-2 py-1 text-xs">
            {t("queue.resumeAll")}
          </button>
          <button type="button" onClick={handleClearEnded} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--split-color)", color: "var(--desc-color)" }}>
            {t("queue.clearEnded")}
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <TaskList tasks={filtered} />
      </div>
      <CompletionModal
        open={completionModal.open}
        firstResultPath={completionModal.firstResultPath}
        batchSize={completionModal.batchSize}
        onClose={closeCompletionModal}
        onShowInQueue={handleShowInQueue}
      />
    </div>
  );
}
