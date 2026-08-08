/** 相对/绝对尺寸解析 — FR-010a */
import type { SizeIntentFields } from "../types";
import { HEIGHT_PRESET_TO_PX, WIDTH_PRESET_TO_PX } from "../constants/sizePresets";

/** Clamp to [2, 4096] and force even (down) — odd dims break some encoders. */
function clampPx(n: number): number {
  const rounded = Math.max(1, Math.min(4096, Math.round(n)));
  const even = rounded - (rounded % 2);
  return Math.max(2, even);
}

/**
 * 将尺寸意图解析为提交用像素宽（及可选高）。
 * - 百分比 / original：按该视频源尺寸
 * - 绝对宽高或固定像素预设：使用意图中的像素值
 */
export function resolveOutputSize(
  intent: SizeIntentFields,
  sourceWidth?: number | null,
  sourceHeight?: number | null
): { width: number; height: number | null } {
  if (intent.usePercent && intent.percent != null && sourceWidth != null && sourceWidth > 0) {
    const w = clampPx((sourceWidth * intent.percent) / 100);
    const h =
      sourceHeight != null && sourceHeight > 0
        ? clampPx((sourceHeight * intent.percent) / 100)
        : null;
    return { width: w, height: h };
  }

  if (intent.sizePreset === "original" && sourceWidth != null && sourceWidth > 0) {
    return {
      width: clampPx(sourceWidth),
      height: sourceHeight != null && sourceHeight > 0 ? clampPx(sourceHeight) : null,
    };
  }

  const presetW = WIDTH_PRESET_TO_PX[intent.sizePreset];
  if (presetW != null) {
    return { width: clampPx(presetW), height: null };
  }

  const presetH = HEIGHT_PRESET_TO_PX[intent.sizePreset];
  if (presetH != null) {
    if (sourceWidth != null && sourceHeight != null && sourceHeight > 0) {
      return { width: clampPx((sourceWidth * presetH) / sourceHeight), height: clampPx(presetH) };
    }
    return { width: clampPx((presetH * 16) / 9), height: clampPx(presetH) };
  }

  if (intent.width != null && intent.width > 0) {
    return {
      width: clampPx(intent.width),
      height: intent.height != null && intent.height > 0 ? clampPx(intent.height) : null,
    };
  }

  if (intent.height != null && intent.height > 0 && sourceWidth != null && sourceHeight != null && sourceHeight > 0) {
    return {
      width: clampPx((sourceWidth * intent.height) / sourceHeight),
      height: clampPx(intent.height),
    };
  }

  return { width: 600, height: null };
}

export function pickSizeIntent(p: SizeIntentFields): SizeIntentFields {
  return {
    sizePreset: p.sizePreset,
    width: p.width,
    height: p.height,
    usePercent: p.usePercent,
    percent: p.percent,
  };
}
