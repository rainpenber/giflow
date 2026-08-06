import { getPlayerRoot, queryVideo } from "./video";

export type PreviewResult =
  | { kind: "frame"; url: string }
  | { kind: "region"; url: string }
  | { kind: "none" };

async function canvasToObjectUrl(canvas: HTMLCanvasElement): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => {
        if (!blob) resolve(null);
        else resolve(URL.createObjectURL(blob));
      }, "image/jpeg", 0.85);
    } catch {
      resolve(null);
    }
  });
}

/** 预览降级：video 帧 → 播放器区域（尽力）→ none */
export async function capturePreview(): Promise<PreviewResult> {
  const video = queryVideo();
  if (video && video.videoWidth > 0 && video.videoHeight > 0) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0);
        const url = await canvasToObjectUrl(canvas);
        if (url) return { kind: "frame", url };
      }
    } catch {
      /* fall through */
    }
  }

  // 区域截图：无 html2canvas 依赖时，用缩小的 video 占位失败则 none
  const root = getPlayerRoot();
  if (root && video && video.videoWidth > 0) {
    try {
      const canvas = document.createElement("canvas");
      const w = Math.min(480, video.videoWidth);
      const h = Math.round((w / video.videoWidth) * video.videoHeight);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
        const url = await canvasToObjectUrl(canvas);
        if (url) return { kind: "region", url };
      }
    } catch {
      /* ignore */
    }
  }

  return { kind: "none" };
}

export function revokePreview(p: PreviewResult): void {
  if (p.kind !== "none") URL.revokeObjectURL(p.url);
}
