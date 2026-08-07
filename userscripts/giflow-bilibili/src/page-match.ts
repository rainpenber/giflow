/** 对齐 Bilibili-Evolved `videoUrls` + 排除 bangumi/cheese + 进度可读 */

export type UrlPattern = string | RegExp;

/** 稍后再看 */
export const watchlaterUrls: UrlPattern[] = [
  "//www.bilibili.com/medialist/play/watchlater",
  "//www.bilibili.com/list/watchlater",
];

/** 收藏夹连播 */
export const favoriteListUrls: UrlPattern[] = [
  "//www.bilibili.com/medialist/play/ml",
  "//www.bilibili.com/list/ml",
];

/** UP 主视频连播 */
export const upListUrls: UrlPattern[] = [
  /\/\/www\.bilibili\.com\/medialist\/play\/\d+/,
  /\/\/www\.bilibili\.com\/list\/\d+/,
];

/** 合集 / list 类 */
export const mediaListUrls: UrlPattern[] = [
  ...watchlaterUrls,
  ...favoriteListUrls,
  ...upListUrls,
  /\/\/www\.bilibili\.com\/list\//,
];

export const festivalUrls: UrlPattern[] = [/\/\/www\.bilibili\.com\/festival\//];

/** Evolved `videoUrls` 等价 */
export const videoUrls: UrlPattern[] = [
  "//www.bilibili.com/video/",
  ...festivalUrls,
  ...mediaListUrls,
];

export const bangumiUrls: UrlPattern[] = ["//www.bilibili.com/bangumi/play/"];
export const cheeseUrls: UrlPattern[] = ["//www.bilibili.com/cheese/"];

export function matchPattern(str: string, pattern: UrlPattern): boolean {
  if (typeof pattern === "string") return str.includes(pattern);
  return pattern.test(str);
}

/** 去掉 query 后匹配（与 Evolved `matchUrlPattern` 一致） */
export function matchUrlPattern(
  url: string,
  pattern: UrlPattern,
  search = "",
): boolean {
  const stripped = search ? url.replace(search, "") : url.split("?")[0] ?? url;
  // Evolved: document.URL.replace(location.search, '') — keep host+path+hash
  const bare = url.includes("?") && !search ? url.replace(/\?.*$/, "") : stripped;
  return matchPattern(bare, pattern);
}

export function matchAnyUrl(url: string, patterns: UrlPattern[]): boolean {
  const bare = url.replace(/\?.*$/, "");
  return patterns.some((p) => matchPattern(bare, p));
}

export function isExcludedBangumiOrCheese(url: string): boolean {
  return matchAnyUrl(url, [...bangumiUrls, ...cheeseUrls]);
}

export function matchesVideoUrls(url: string): boolean {
  if (isExcludedBangumiOrCheese(url)) return false;
  return matchAnyUrl(url, videoUrls);
}

export type ProgressReader = () => number | null;

export function canReadProgress(read: ProgressReader = defaultProgressReader): boolean {
  const t = read();
  return typeof t === "number" && Number.isFinite(t) && t >= 0;
}

function defaultProgressReader(): number | null {
  if (typeof document === "undefined") return null;
  const video =
    document.querySelector<HTMLVideoElement>(
      "video.bpx-player-video-area video, .bpx-player-container video, #bilibili-player video, video",
    ) ?? document.querySelector("video");
  if (!video) return null;
  if (!Number.isFinite(video.currentTime)) return null;
  return video.currentTime;
}

/** 运行时门禁：URL 匹配 videoUrls 且能读进度 */
export function isSupportedPage(
  url: string = typeof location !== "undefined" ? location.href : "",
  readProgress: ProgressReader = defaultProgressReader,
): boolean {
  if (!matchesVideoUrls(url)) return false;
  return canReadProgress(readProgress);
}
