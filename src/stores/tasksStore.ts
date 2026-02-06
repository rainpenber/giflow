/** 转换任务队列 (data-model ConversionTask[]) */
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { ConversionParams } from "../types";

export type TaskStatus = "running" | "paused" | "completed" | "failed" | "cancelled";

export interface ConversionTask {
  id: string;
  sourcePath: string;
  displayName: string;
  fileSize: number;
  thumbnailUrl: string | null;
  params: ConversionParams;
  status: TaskStatus;
  progressPercent: number;
  progressMessage: string;
  resultPath: string | null;
  errorLog: string | null;
  createdAt: number;
  updatedAt: number;
}

/** 结束模态框状态（data-model §3 应用级状态）— 与契约 task-completed 的 resultPath 对齐 */
export interface CompletionModalState {
  open: boolean;
  firstResultPath: string | null;
  batchSize: number;
}

interface TasksState {
  tasks: ConversionTask[];
  lastBatchTaskIds: string[];
  completionModal: CompletionModalState;
  loadTasks: (tasks: ConversionTask[]) => void;
  addTasks: (tasks: ConversionTask[]) => void;
  setLastBatchTaskIds: (ids: string[]) => void;
  updateTask: (
    id: string,
    patch: Partial<
      Pick<
        ConversionTask,
        | "status"
        | "progressPercent"
        | "progressMessage"
        | "resultPath"
        | "errorLog"
        | "updatedAt"
      >
    >
  ) => void;
  removeTask: (id: string) => void;
  clearCompleted: () => void;
  openCompletionModal: (firstResultPath: string | null, batchSize: number) => void;
  closeCompletionModal: () => void;
}

const initialModal: CompletionModalState = {
  open: false,
  firstResultPath: null,
  batchSize: 0,
};

export const useTasksStore = create<TasksState>((set) => ({
  tasks: [],
  lastBatchTaskIds: [],
  completionModal: initialModal,
  loadTasks: (tasks) => set({ tasks }),
  addTasks: (tasks) =>
    set((state) => ({
      tasks: [...state.tasks, ...tasks],
      lastBatchTaskIds: tasks.map((t) => t.id),
    })),
  setLastBatchTaskIds: (ids) => set({ lastBatchTaskIds: ids }),
  updateTask: (id, patch) =>
    set((state) => ({
      tasks: state.tasks.map((t) =>
        t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t
      ),
    })),
  removeTask: (id) =>
    set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id) })),
  clearCompleted: () =>
    set((state) => ({
      tasks: state.tasks.filter(
        (t) =>
          t.status !== "completed" &&
          t.status !== "failed" &&
          t.status !== "cancelled"
      ),
    })),
  openCompletionModal: (firstResultPath, batchSize) =>
    set({
      completionModal: {
        open: true,
        firstResultPath,
        batchSize,
      },
    }),
  closeCompletionModal: () =>
    set({ completionModal: initialModal }),
}));

/** Persist current tasks to app_data_dir/tasks.json. Call after addTasks, updateTask, removeTask, clearCompleted. */
export async function persistTasks(): Promise<void> {
  try {
    const tasks = useTasksStore.getState().tasks;
    await invoke("set_persisted_tasks", { json: JSON.stringify(tasks) });
  } catch (e) {
    console.error("persistTasks failed", e);
  }
}
