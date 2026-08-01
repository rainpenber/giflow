/** 待转换视频列表 (data-model PendingVideo[]) */
import { create } from "zustand";
import type { PendingVideo } from "../types";
import type { ConversionParams } from "../types";

interface PendingVideosState {
  videos: PendingVideo[];
  /** 返回新建项的 id，便于后续写缩略图（避免同 path 重复时 find 到旧项） */
  add: (v: Omit<PendingVideo, "id">) => string;
  updateVideoParams: (id: string, patch: Partial<ConversionParams>) => void;
  remove: (id: string) => void;
  setWarning: (id: string, warningOutOfRange: boolean) => void;
  setThumbnail: (id: string, thumbnailUrl: string) => void;
  clear: () => void;
}

function trimDisplayName(path: string, maxLen = 24): string {
  const name = path.split(/[/\\]/).pop() ?? path;
  return name.length > maxLen ? name.slice(0, maxLen - 3) + "..." : name;
}

export const usePendingVideosStore = create<PendingVideosState>((set) => ({
  videos: [],
  add: (v) => {
    const id = crypto.randomUUID();
    set((state) => ({
      videos: [
        ...state.videos,
        {
          ...v,
          id,
          displayName: v.displayName || trimDisplayName(v.sourcePath),
        },
      ],
    }));
    return id;
  },
  updateVideoParams: (id, patch) =>
    set((state) => ({
      videos: state.videos.map((x) =>
        x.id === id ? { ...x, params: { ...x.params, ...patch } } : x
      ),
    })),
  remove: (id) =>
    set((state) => ({
      videos: state.videos.filter((x) => x.id !== id),
    })),
  setWarning: (id, warningOutOfRange) =>
    set((state) => {
      const entry = state.videos.find((x) => x.id === id);
      const willChange = entry?.warningOutOfRange !== warningOutOfRange;
      if (!willChange) return state;
      return {
        videos: state.videos.map((x) =>
          x.id === id ? { ...x, warningOutOfRange } : x
        ),
      };
    }),
  setThumbnail: (id, thumbnailUrl) =>
    set((state) => ({
      videos: state.videos.map((x) =>
        x.id === id ? { ...x, thumbnailUrl } : x
      ),
    })),
  clear: () => set({ videos: [] }),
}));
