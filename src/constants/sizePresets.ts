/** Size presets per idea.md (T024, US3) — 与后端 scale 对齐：仅传 width 时后端用 scale=W:-2 */

export const SIZE_PRESETS: Record<string, string> = {
  custom: "自定义",
  original: "原始宽高",
  width800: "800 × 自动高度",
  width600: "600 × 自动高度",
  width540: "540 × 自动高度",
  width500: "500 × 自动高度",
  width480: "480 × 自动高度",
  width400: "400 × 自动高度",
  width320: "320 × 自动高度",
  height720: "自动宽度 × 720",
  height480: "自动宽度 × 480",
  height360: "自动宽度 × 360",
  height320: "自动宽度 × 320",
};

/** 仅宽度类预设 → 用于后端 ffmpeg scale=width:-2 */
export const WIDTH_PRESET_TO_PX: Record<string, number> = {
  width800: 800,
  width600: 600,
  width540: 540,
  width500: 500,
  width480: 480,
  width400: 400,
  width320: 320,
};

/** 仅高度类预设 → 前端需换算为 width 或传 height；后端当前仅支持 width，高度类需换算为等比例 width */
export const HEIGHT_PRESET_TO_PX: Record<string, number> = {
  height720: 720,
  height480: 480,
  height360: 360,
  height320: 320,
};

/** 百分比预设（启用「百分比」时下拉显示） */
export const PERCENT_PRESETS: Record<string, string> = {
  pct100: "100%",
  pct80: "80%",
  pct60: "60%",
  pct50: "50%",
  pct30: "30%",
};

export const PERCENT_PRESET_TO_VALUE: Record<string, number> = {
  pct100: 100,
  pct80: 80,
  pct60: 60,
  pct50: 50,
  pct30: 30,
};

/**
 * 默认「视频宽度×50% 最相近」预设：根据视频宽选最接近的宽度预设。
 * 与契约一致：提交时 params.width 为像素数，后端 TaskParamsPayload.width (u32)。
 */
export function defaultPresetForVideoWidth(videoWidth: number | null | undefined): string {
  if (videoWidth == null || videoWidth <= 0) return "width600";
  const half = Math.round(videoWidth * 0.5);
  let best = "width600";
  let bestDiff = Math.abs(600 - half);
  for (const [key, w] of Object.entries(WIDTH_PRESET_TO_PX)) {
    const d = Math.abs(w - half);
    if (d < bestDiff) {
      bestDiff = d;
      best = key;
    }
  }
  return best;
}

export function presetToWidth(preset: string, _aspectRatio?: number): number | null {
  const w = WIDTH_PRESET_TO_PX[preset];
  if (w != null) return w;
  if (HEIGHT_PRESET_TO_PX[preset] != null) {
    // 高度预设：若需后端仅 width，这里返回 null 表示由前端用 height 换算；当前后端只认 width，故用常见 16:9 换算
    const h = HEIGHT_PRESET_TO_PX[preset];
    return Math.round((h * 16) / 9);
  }
  return null;
}

export function presetToHeight(preset: string, _aspectRatio?: number): number | null {
  const h = HEIGHT_PRESET_TO_PX[preset];
  if (h != null) return h;
  const w = WIDTH_PRESET_TO_PX[preset];
  if (w != null) return Math.round((w * 9) / 16);
  return null;
}
