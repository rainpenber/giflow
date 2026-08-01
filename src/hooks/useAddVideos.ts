/** 共享：选择/拖入视频并加入待转换队列，含进度弹窗。
 *  拖拽入库只走 Tauri `files-dropped`（本 hook 内订阅一次）；勿再在 DOM onDrop 里调用 addPaths，否则会重复。
 */
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { usePendingVideosStore } from "../stores";
import { defaultConversionParams } from "../types";
import { logger } from "../lib/logger";

function trimDisplayName(path: string, maxLen = 24): string {
  const name = path.split(/[/\\]/).pop() ?? path;
  return name.length > maxLen ? name.slice(0, maxLen - 3) + "..." : name;
}

export function useAddVideos() {
  const add = usePendingVideosStore((s) => s.add);
  const setThumbnail = usePendingVideosStore((s) => s.setThumbnail);
  const videos = usePendingVideosStore((s) => s.videos);
  const [importDialog, setImportDialog] = useState<{ done: number; total: number } | null>(null);

  const addPaths = useCallback(
    async (
      paths: string[],
      options?: { onProgress?: (done: number, total: number) => void }
    ) => {
      if (!paths.length) return;
      const useDialog = paths.length > 1 && !options?.onProgress;
      if (useDialog) setImportDialog({ done: 0, total: paths.length });
      const onProgress =
        options?.onProgress ??
        (useDialog ? (done, total) => setImportDialog({ done, total }) : undefined);
      for (let i = 0; i < paths.length; i++) {
        const path = paths[i];
        let durationSeconds: number | null = null;
        let sourceWidth: number | null = null;
        let sourceHeight: number | null = null;
        let fileSize = 0;
        try {
          const meta = await invoke<{
            durationSeconds?: number | null;
            width?: number | null;
            height?: number | null;
            fileSize?: number | null;
          }>("get_video_metadata", { path });
          durationSeconds = meta.durationSeconds ?? null;
          sourceWidth = meta.width ?? null;
          sourceHeight = meta.height ?? null;
          logger.info("add-video: metadata loaded", {
            path,
            durationSeconds,
            sourceWidth,
            sourceHeight,
            fileSize,
          });
          fileSize = meta.fileSize ?? 0;
        } catch {
          logger.error("add-video: get_video_metadata failed", { path });
        }
        const id = add({
          sourcePath: path,
          displayName: trimDisplayName(path),
          fileSize,
          thumbnailUrl: null,
          durationSeconds,
          sourceWidth,
          sourceHeight,
          warningOutOfRange: false,
          params: {
            ...defaultConversionParams,
            inPointSeconds: 0,
            outPointSeconds: durationSeconds ?? 60,
          },
        });
        try {
          const { thumbnailDataUrl } = await invoke<{ thumbnailDataUrl: string }>(
            "get_video_thumbnail",
            { path }
          );
          setThumbnail(id, thumbnailDataUrl);
          logger.info("add-video: thumbnail loaded", {
            path,
            id,
            bytes: thumbnailDataUrl.length,
          });
        } catch {
          logger.error("add-video: get_video_thumbnail failed", { path, id });
        }
        onProgress?.(i + 1, paths.length);
      }
      if (useDialog) setImportDialog(null);
    },
    [add, setThumbnail]
  );

  // 全应用仅应有一处订阅（ConvertPage）；UploadArea 不要再挂 useAddVideos
  useEffect(() => {
    const unlisten = listen<string[]>("files-dropped", (e) => {
      const paths = Array.isArray(e.payload) ? e.payload : [];
      if (!paths.length) return;
      if (paths.length > 1) {
        setImportDialog({ done: 0, total: paths.length });
        void addPaths(paths, {
          onProgress: (done, total) => setImportDialog({ done, total }),
        }).then(() => setImportDialog(null));
      } else {
        void addPaths(paths);
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [addPaths]);

  const pickAndAdd = useCallback(async () => {
    let paths: string[] = [];
    try {
      const result = await invoke<{ paths: string[] }>("select_video_files");
      paths = result.paths ?? [];
    } catch {
      return;
    }
    if (paths.length > 1) {
      setImportDialog({ done: 0, total: paths.length });
      await addPaths(paths, {
        onProgress: (done, total) => setImportDialog({ done, total }),
      });
      setImportDialog(null);
    } else {
      await addPaths(paths);
    }
  }, [addPaths]);

  return { addPaths, pickAndAdd, importDialog, videos };
}
