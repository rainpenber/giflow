/** 将本地视频加入待转换列表（含元数据与缩略图） */
import { invoke } from "@tauri-apps/api/core";
import { HEIGHT_PRESET_TO_PX } from "../constants/sizePresets";
import { useAppSettingsStore, usePendingVideosStore } from "../stores";
import { defaultConversionParams, type ConversionParams } from "../types";

function trimDisplayName(name: string, maxLen = 32): string {
  return name.length > maxLen ? name.slice(0, maxLen - 3) + "..." : name;
}

/** B 站画质 qn → GIF 高度预设（仅网络下载来源） */
export function sizeParamsFromQn(qn: number): Pick<
  ConversionParams,
  "sizePreset" | "width" | "height" | "usePercent" | "percent"
> {
  const preset = qn >= 32 ? "height480" : "height360";
  const h = HEIGHT_PRESET_TO_PX[preset] ?? (qn >= 32 ? 480 : 360);
  return {
    sizePreset: preset,
    width: null,
    height: h,
    usePercent: false,
    percent: null,
  };
}

export async function addPendingFromLocalVideo(opts: {
  sourcePath: string;
  displayName?: string;
  inPointSeconds?: number;
  outPointSeconds?: number | null;
  /** 来自 B 站/网络下载：按画质匹配尺寸，GIF 默认写到系统下载目录 */
  fromNetwork?: boolean;
  /** 有效画质 qn（fromNetwork 时用于尺寸预设） */
  sourceQn?: number | null;
}): Promise<string> {
  const add = usePendingVideosStore.getState().add;
  const setThumbnail = usePendingVideosStore.getState().setThumbnail;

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
    }>("get_video_metadata", { path: opts.sourcePath });
    durationSeconds = meta.durationSeconds ?? null;
    sourceWidth = meta.width ?? null;
    sourceHeight = meta.height ?? null;
    fileSize = meta.fileSize ?? 0;
  } catch {
    /* keep nulls */
  }

  const inSec = opts.inPointSeconds ?? 0;
  let outSec = opts.outPointSeconds ?? null;
  if (outSec == null || outSec <= 0) {
    outSec = durationSeconds ?? 60;
  } else if (durationSeconds != null && outSec > durationSeconds) {
    outSec = durationSeconds;
  }
  if (outSec <= inSec) {
    outSec = durationSeconds != null && durationSeconds > inSec ? durationSeconds : inSec + 1;
  }

  const sizePatch = (() => {
    if (!opts.fromNetwork) return {};
    if (opts.sourceQn != null && opts.sourceQn > 0) {
      return sizeParamsFromQn(opts.sourceQn);
    }
    // 无 qn 时按源视频高度兜底
    if (sourceHeight != null && sourceHeight > 0) {
      return sizeParamsFromQn(sourceHeight >= 480 ? 32 : 16);
    }
    return sizeParamsFromQn(32);
  })();

  let outputPatch: Partial<ConversionParams> = {};
  if (opts.fromNetwork) {
    const s = useAppSettingsStore.getState().settings;
    const mode = s.defaultOutputMode;
    if (mode === "sourceDir") {
      outputPatch = { outputMode: "sourceDir", customOutputDir: null };
    } else if (mode === "customDir") {
      outputPatch = {
        outputMode: "customDir",
        customOutputDir: s.defaultCustomOutputDir,
      };
    } else {
      // downloadsDir（或旧默认）：解析系统下载目录
      try {
        const r = await invoke<{ path: string | null }>("get_downloads_dir");
        outputPatch = {
          outputMode: "downloadsDir",
          customOutputDir: r.path ?? s.defaultCustomOutputDir,
        };
      } catch {
        outputPatch = {
          outputMode: "downloadsDir",
          customOutputDir: s.defaultCustomOutputDir,
        };
      }
    }
  }

  const id = add({
    sourcePath: opts.sourcePath,
    displayName: trimDisplayName(opts.displayName || opts.sourcePath),
    fileSize,
    thumbnailUrl: null,
    durationSeconds,
    sourceWidth,
    sourceHeight,
    warningOutOfRange: false,
    params: {
      ...defaultConversionParams,
      ...sizePatch,
      ...outputPatch,
      inPointSeconds: inSec,
      outPointSeconds: outSec,
    },
  });

  try {
    const { thumbnailDataUrl } = await invoke<{ thumbnailDataUrl: string }>(
      "get_video_thumbnail",
      { path: opts.sourcePath },
    );
    setThumbnail(id, thumbnailDataUrl);
  } catch {
    /* ignore */
  }

  return id;
}
