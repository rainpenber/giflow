/** B 站下载相关前端类型 — 对齐 specs/003-bilibili-download/data-model.md */

export type DownloadTaskStatus =
  | "suspended"
  | "queued"
  | "downloading"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled"
  | "cleared";

export type CacheLocationMode = "appData" | "besideExe" | "custom";

export interface BiliAuthStatus {
  isLoggedIn: boolean;
  uname?: string;
  vipStatus?: boolean;
  vipType?: number;
  valid: boolean;
}

export interface VideoQuality {
  qn: number;
  label: string;
  width?: number;
  height?: number;
}

export interface DownloadTask {
  id: string;
  bvid: string;
  page: number;
  cid: string;
  title: string;
  coverUrl?: string | null;
  targetQn: number;
  effectiveQn?: number | null;
  status: DownloadTaskStatus;
  progressPercent: number;
  progressMessage: string;
  errorLog?: string | null;
  cacheKey?: string | null;
  localPath?: string | null;
  pendingIn?: number | null;
  pendingOut?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CacheDeletePreviewItem {
  cacheKey: string;
  title: string;
  filePath: string;
  fileSize: number;
}

export interface CacheDeletePreview {
  items: CacheDeletePreviewItem[];
  totalCount: number;
  totalBytes: number;
  truncated: boolean;
  omittedCount: number;
}

/** 默认选档：有 80 选 80，否则最大 qn */
export function pickDefaultQn(qualities: VideoQuality[]): number | undefined {
  if (qualities.some((q) => q.qn === 80)) return 80;
  if (qualities.length === 0) return undefined;
  return Math.max(...qualities.map((q) => q.qn));
}

/** qn → 可读画质（无接口 label 时兜底） */
export function qualityLabelFromQn(qn: number): string {
  switch (qn) {
    case 6:
      return "240P";
    case 16:
      return "360P";
    case 32:
      return "480P";
    case 64:
      return "720P";
    case 74:
      return "720P60";
    case 80:
      return "1080P";
    case 100:
      return "智能修复";
    case 112:
      return "1080P+";
    case 116:
      return "1080P60";
    case 120:
      return "4K";
    case 125:
      return "HDR";
    case 126:
      return "杜比视界";
    case 127:
      return "8K";
    case 129:
      return "HDR Vivid";
    default:
      return `qn ${qn}`;
  }
}
