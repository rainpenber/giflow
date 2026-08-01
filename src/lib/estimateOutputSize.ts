/** 启发式预估 GIF/WebP 输出体积（约数，误差约 ±30–50%） */

export type EstimateFormat = "gif" | "webp";

export interface EstimateOutputSizeInput {
  durationSec: number;
  fps: number;
  width: number;
  height?: number | null;
  quality: number;
  format: EstimateFormat;
}

/**
 * frames = max(1, durationSec * fps)
 * pixels = width * height（height 未知时按 16:9 由 width 推）
 * q = quality/100
 * GIF:  bytes ≈ frames * pixels * (0.04 + 0.12*(1-q)) * 0.55
 * WebP: bytes ≈ frames * pixels * (0.015 + 0.05*(1-q)) * 0.45
 */
export function estimateOutputSizeBytes(input: EstimateOutputSizeInput): number {
  const duration = Math.max(0, input.durationSec);
  const fps = Math.max(1, input.fps);
  const width = Math.max(1, Math.round(input.width));
  const height =
    input.height != null && input.height > 0
      ? Math.round(input.height)
      : Math.max(1, Math.round((width * 9) / 16));
  const q = Math.min(100, Math.max(0, input.quality)) / 100;
  const frames = Math.max(1, duration * fps);
  const pixels = width * height;
  const perPixel =
    input.format === "webp"
      ? (0.015 + 0.05 * (1 - q)) * 0.45
      : (0.04 + 0.12 * (1 - q)) * 0.55;
  return Math.max(1, Math.round(frames * pixels * perPixel));
}

export function formatEstimatedSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${mb.toFixed(0)} MB` : `${mb.toFixed(1)} MB`;
}
