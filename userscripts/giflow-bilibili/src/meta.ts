declare global {
  interface Window {
    __INITIAL_STATE__?: {
      videoData?: { bvid?: string; title?: string };
      p?: number;
    };
  }
}

export function parseBvid(): string {
  const m = location.pathname.match(/\/(BV[\w]+)/i);
  if (m?.[1]) return `BV${m[1].slice(2)}`;
  const state = window.__INITIAL_STATE__;
  if (state?.videoData?.bvid) {
    const b = state.videoData.bvid;
    return b.startsWith("BV") || b.startsWith("bv") ? `BV${b.slice(2)}` : b;
  }
  // list / festival：尝试从播放器或链接取
  const a = document.querySelector<HTMLAnchorElement>('a[href*="/video/BV"]');
  const hm = a?.href.match(/\/(BV[\w]+)/i);
  if (hm?.[1]) return `BV${hm[1].slice(2)}`;
  return "";
}

export function parsePage(): number {
  const q = new URLSearchParams(location.search).get("p");
  if (q) {
    const n = Number(q);
    if (Number.isFinite(n) && n >= 1) return Math.floor(n);
  }
  const state = window.__INITIAL_STATE__;
  if (typeof state?.p === "number" && state.p >= 1) return state.p;
  return 1;
}

export function getTitle(): string {
  const state = window.__INITIAL_STATE__;
  if (state?.videoData?.title) return state.videoData.title;
  return document.title.replace(/\s*[_-]\s*bilibili.*$/i, "").trim();
}
