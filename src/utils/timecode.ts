/**
 * 时间码 00:00:aa:bb（时:分:秒:帧），与视频编辑软件一致。
 * 帧率 fps 用于秒与帧的换算（1 帧 = 1/fps 秒）。
 */

/**
 * 秒数 -> 时间码。showHours 为 false 且不足 1 小时时输出 MM:SS:FF，否则 HH:MM:SS:FF
 */
export function secondsToTimecode(seconds: number, fps: number, showHours?: boolean): string {
  const f = Math.max(1, Math.round(fps));
  const totalFrames = Math.max(0, Math.floor(seconds * f));
  const ff = totalFrames % f;
  const totalSecs = Math.floor(totalFrames / f);
  const ss = totalSecs % 60;
  const mm = Math.floor(totalSecs / 60) % 60;
  const hh = Math.floor(totalSecs / 3600);
  if (showHours === false && hh === 0) {
    return [mm.toString().padStart(2, "0"), ss.toString().padStart(2, "0"), ff.toString().padStart(2, "0")].join(":");
  }
  return [
    hh.toString().padStart(2, "0"),
    mm.toString().padStart(2, "0"),
    ss.toString().padStart(2, "0"),
    ff.toString().padStart(2, "0"),
  ].join(":");
}

/**
 * 时间码 HH:MM:SS:FF、MM:SS:FF 或 HH:MM:SS、MM:SS -> 秒数
 * 若格式无效返回 NaN。
 */
export function timecodeToSeconds(tc: string, fps: number): number {
  const f = Math.max(1, Math.round(fps));
  const parts = tc.trim().split(":").map((p) => parseInt(p, 10));
  if (parts.length === 4) {
    const [hh, mm, ss, ff] = parts;
    if (parts.some((n) => isNaN(n) || n < 0)) return NaN;
    if (ff >= f) return NaN;
    return hh * 3600 + mm * 60 + ss + ff / f;
  }
  if (parts.length === 3) {
    const [a, b, c] = parts;
    if (parts.some((n) => isNaN(n) || n < 0)) return NaN;
    if (c < f) return a * 60 + b + c / f;
    return a * 3600 + b * 60 + c;
  }
  if (parts.length === 2) {
    const [a, b] = parts;
    if (parts.some((n) => isNaN(n) || n < 0)) return NaN;
    return a * 60 + b;
  }
  return NaN;
}
