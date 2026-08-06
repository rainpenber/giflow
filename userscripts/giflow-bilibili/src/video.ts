const VIDEO_SELECTORS = [
  "video.bpx-player-video-area video",
  ".bpx-player-container video",
  "#bilibili-player video",
  ".bilibili-player-video video",
  "video",
];

export function queryVideo(): HTMLVideoElement | null {
  for (const sel of VIDEO_SELECTORS) {
    const el = document.querySelector<HTMLVideoElement>(sel);
    if (el && Number.isFinite(el.currentTime)) return el;
  }
  return null;
}

export function getCurrentTime(): number | null {
  const v = queryVideo();
  if (!v || !Number.isFinite(v.currentTime)) return null;
  return v.currentTime;
}

export function getPlayerRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(".bpx-player-container") ??
    document.querySelector<HTMLElement>("#bilibili-player") ??
    document.querySelector<HTMLElement>(".bilibili-player-video") ??
    queryVideo()?.parentElement ??
    null
  );
}
