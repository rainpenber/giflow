import type { ThemeMode } from "./settings";

export function showToast(message: string, ms = 2200): void {
  const el = document.createElement("div");
  el.className = "giflow-toast";
  el.textContent = message;
  document.documentElement.appendChild(el);
  requestAnimationFrame(() => el.classList.add("giflow-toast--show"));
  window.setTimeout(() => {
    el.classList.remove("giflow-toast--show");
    window.setTimeout(() => el.remove(), 280);
  }, ms);
}

/** 长按标定期间的持续提示（类 sonner） */
let captureToastEl: HTMLElement | null = null;
let captureToastTimer: number | null = null;

export function showCaptureToast(inPoint: number): void {
  hideCaptureToast();
  const el = document.createElement("div");
  el.className = "giflow-toast giflow-toast--capture giflow-toast--show";
  el.id = "giflow-capture-toast";
  document.documentElement.appendChild(el);
  captureToastEl = el;

  const tick = () => {
    if (!captureToastEl) return;
    const video =
      document.querySelector<HTMLVideoElement>(
        ".bpx-player-container video, #bilibili-player video, video",
      ) ?? null;
    const now = video && Number.isFinite(video.currentTime) ? video.currentTime : inPoint;
    const elapsed = Math.max(0, now - inPoint);
    captureToastEl.textContent = `正在截取 GIF · 已标定 ${elapsed.toFixed(1)}s`;
  };
  tick();
  captureToastTimer = window.setInterval(tick, 200);
}

export function hideCaptureToast(): void {
  if (captureToastTimer != null) {
    window.clearInterval(captureToastTimer);
    captureToastTimer = null;
  }
  captureToastEl?.remove();
  captureToastEl = null;
  document.getElementById("giflow-capture-toast")?.remove();
}

/**
 * 彩虹发光边框：fixed overlay 对齐「视频画面区」，用 mask 镂空中间，避免盖住画面。
 * 优先对准 .bpx-player-video-area（用户页结构），勿挂整块 #bilibili-player。
 */
let borderOverlay: HTMLElement | null = null;
let borderRaf: number | null = null;
let borderTarget: HTMLElement | null = null;

function findVideoFrameEl(): HTMLElement | null {
  const video =
    document.querySelector<HTMLVideoElement>(
      ".bpx-player-video-wrap video, .bpx-player-video-area video, #bilibili-player video, video",
    ) ?? null;

  return (
    document.querySelector<HTMLElement>(".bpx-player-video-area") ??
    document.querySelector<HTMLElement>(".bpx-player-video-wrap") ??
    document.querySelector<HTMLElement>(".bpx-player-video-perch") ??
    video?.closest<HTMLElement>(".bpx-player-video-area") ??
    video?.parentElement ??
    null
  );
}

function syncBorderPosition(): void {
  if (!borderOverlay || !borderTarget) return;
  // 目标可能被播放器重建，每帧再确认一次
  if (!borderTarget.isConnected) {
    borderTarget = findVideoFrameEl();
    if (!borderTarget) return;
  }
  const r = borderTarget.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return;
  borderOverlay.style.left = `${r.left}px`;
  borderOverlay.style.top = `${r.top}px`;
  borderOverlay.style.width = `${r.width}px`;
  borderOverlay.style.height = `${r.height}px`;
}

export function setPlayerBorder(active: boolean): void {
  if (!active) {
    if (borderRaf != null) {
      cancelAnimationFrame(borderRaf);
      borderRaf = null;
    }
    borderOverlay?.remove();
    borderOverlay = null;
    borderTarget = null;
    document.querySelectorAll(".giflow-marking-border").forEach((el) => {
      el.classList.remove("giflow-marking-border");
    });
    return;
  }

  const root = findVideoFrameEl();
  if (!root) return;

  borderTarget = root;
  if (!borderOverlay) {
    borderOverlay = document.createElement("div");
    borderOverlay.className = "giflow-rainbow-border";
    borderOverlay.setAttribute("aria-hidden", "true");
    document.documentElement.appendChild(borderOverlay);
  }

  const loop = () => {
    syncBorderPosition();
    borderRaf = requestAnimationFrame(loop);
  };
  syncBorderPosition();
  if (borderRaf == null) borderRaf = requestAnimationFrame(loop);
}

export function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyThemeTo(el: HTMLElement, mode: ThemeMode): void {
  el.dataset.theme = resolveTheme(mode);
}

export function injectStyles(): void {
  if (document.getElementById("giflow-bili-styles")) return;
  const style = document.createElement("style");
  style.id = "giflow-bili-styles";
  style.textContent = `
.giflow-rainbow-border {
  position: fixed;
  z-index: 2147483645;
  pointer-events: none;
  box-sizing: border-box;
  border-radius: 6px;
  /* 环宽：padding + mask 镂空 content-box，中间完全透明，不会盖住 video */
  padding: 3px;
  background: linear-gradient(120deg, #ff0080, #ffea00, #00f5a0, #00c2ff, #7b61ff, #ff0080);
  background-size: 300% 300%;
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  mask-composite: exclude;
  box-shadow:
    0 0 10px rgba(255, 0, 128, 0.45),
    0 0 18px rgba(0, 194, 255, 0.35);
  animation: giflow-rainbow-spin 2.2s linear infinite, giflow-rainbow-glow 1.4s ease-in-out infinite;
}
@keyframes giflow-rainbow-spin {
  0% { background-position: 0% 50%; }
  100% { background-position: 100% 50%; }
}
@keyframes giflow-rainbow-glow {
  0%, 100% { opacity: 0.9; }
  50% { opacity: 1; }
}

.giflow-toast {
  position: fixed;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%) translateY(12px);
  z-index: 2147483646;
  padding: 10px 16px;
  border-radius: 10px;
  background: rgba(20, 20, 24, 0.92);
  color: #fff;
  font-size: 13px;
  opacity: 0;
  transition: opacity .2s, transform .2s;
  pointer-events: none;
  max-width: min(90vw, 420px);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
}
.giflow-toast--show { opacity: 1; transform: translateX(-50%) translateY(0); }
.giflow-toast--capture {
  bottom: 96px;
  background: rgba(12, 18, 28, 0.94);
  border: 1px solid rgba(0, 194, 255, 0.35);
  box-shadow: 0 8px 28px rgba(0,0,0,.35);
}

.giflow-modal-mask {
  position: fixed; inset: 0; z-index: 2147483645;
  background: rgba(0,0,0,.45);
  display: flex; align-items: center; justify-content: center;
  padding: 16px;
}
.giflow-modal {
  width: min(440px, 100%);
  max-height: min(85vh, 720px);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: 12px;
  padding: 16px;
  box-shadow: 0 12px 40px rgba(0,0,0,.25);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  border: 1px solid transparent;
}
.giflow-modal[data-theme="light"] {
  background: #fff;
  color: #1a1a1a;
  border-color: #e5e5e5;
}
.giflow-modal[data-theme="dark"] {
  background: #1e2228;
  color: #e8eaed;
  border-color: rgba(255,255,255,.12);
}
.giflow-modal h3 { margin: 0 0 8px; font-size: 16px; }
.giflow-modal .desc { font-size: 13px; margin: 0 0 12px; }
.giflow-modal[data-theme="light"] .desc { color: #666; }
.giflow-modal[data-theme="dark"] .desc { color: #9aa0a6; }
.giflow-modal img {
  width: 100%; max-height: 200px; object-fit: contain;
  background: #111; border-radius: 8px; margin-bottom: 12px;
}
.giflow-modal label { display: block; font-size: 12px; margin: 8px 0 4px; }
.giflow-modal[data-theme="light"] label { color: #666; }
.giflow-modal[data-theme="dark"] label { color: #9aa0a6; }
.giflow-modal select, .giflow-modal input {
  width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 6px;
  font: inherit;
}
.giflow-modal[data-theme="light"] select,
.giflow-modal[data-theme="light"] input {
  border: 1px solid #ddd; background: #fff; color: #1a1a1a;
}
.giflow-modal[data-theme="dark"] select,
.giflow-modal[data-theme="dark"] input {
  border: 1px solid rgba(255,255,255,.16); background: #2a2f36; color: #e8eaed;
}
.giflow-modal .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.giflow-modal button {
  border-radius: 8px;
  padding: 6px 12px; cursor: pointer; font-size: 13px;
}
.giflow-modal[data-theme="light"] button {
  border: 1px solid #ddd; background: #f7f7f7; color: #1a1a1a;
}
.giflow-modal[data-theme="dark"] button {
  border: 1px solid rgba(255,255,255,.16); background: #2a2f36; color: #e8eaed;
}
.giflow-modal button.primary { background: #00aeec; border-color: #00aeec; color: #fff; }
.giflow-gear {
  position: fixed; right: 18px; bottom: 88px; z-index: 2147483640;
  width: 40px; height: 40px; border-radius: 50%;
  border: none; background: rgba(0,174,236,.95); color: #fff;
  font-size: 18px; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.2);
}
.giflow-tabs { display: flex; gap: 8px; margin-bottom: 12px; }
.giflow-tabs button.active { background: #00aeec; color: #fff; border-color: #00aeec; }
.giflow-history-resend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
.giflow-history-resend select { min-width: 7rem; }
.giflow-history-item {
  border-radius: 8px; padding: 8px; margin-bottom: 8px;
  font-size: 12px;
}
.giflow-modal[data-theme="light"] .giflow-history-item { border: 1px solid #eee; }
.giflow-modal[data-theme="dark"] .giflow-history-item { border: 1px solid rgba(255,255,255,.12); }
`;
  document.documentElement.appendChild(style);
}
