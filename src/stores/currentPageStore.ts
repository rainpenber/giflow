/** Current page: convert | queue | settings (FR-009a) */
import { create } from "zustand";

export type PageId = "convert" | "download" | "queue" | "settings";

interface CurrentPageState {
  page: PageId;
  setPage: (page: PageId) => void;
}

export const useCurrentPageStore = create<CurrentPageState>((set) => ({
  page: "convert",
  setPage: (page) => set({ page }),
}));
