/** 下载任务列表 store */
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { DownloadTask } from "../types/bili";

interface DownloadTasksState {
  tasks: DownloadTask[];
  setTasks: (tasks: DownloadTask[]) => void;
  upsertTask: (task: DownloadTask) => void;
  patchTask: (id: string, patch: Partial<DownloadTask>) => void;
  loadFromBackend: () => Promise<void>;
}

export const useDownloadTasksStore = create<DownloadTasksState>((set, get) => ({
  tasks: [],
  setTasks: (tasks) => set({ tasks }),
  upsertTask: (task) =>
    set((s) => {
      const i = s.tasks.findIndex((t) => t.id === task.id);
      if (i < 0) return { tasks: [task, ...s.tasks] };
      const next = s.tasks.slice();
      next[i] = task;
      return { tasks: next };
    }),
  patchTask: (id, patch) =>
    set((s) => ({
      tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),
  loadFromBackend: async () => {
    try {
      const r = await invoke<{ tasks: DownloadTask[] }>("bili_download_list");
      get().setTasks(r.tasks ?? []);
    } catch {
      /* ignore */
    }
  },
}));
