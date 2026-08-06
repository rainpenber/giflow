/** Types per data-model.md (001 + 002-webp-apply-split) */

export type OutputFormat = "gif" | "webp";

export interface PendingVideo {
  id: string;
  sourcePath: string;
  displayName: string;
  fileSize: number;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  /** 视频原始宽（用于尺寸预设与百分比），契约 get_video_metadata 返回 width */
  sourceWidth?: number | null;
  /** 视频原始高，契约 get_video_metadata 返回 height */
  sourceHeight?: number | null;
  warningOutOfRange: boolean;
  /** 独立模式下的转换参数（含出入点） */
  params: ConversionParams;
}

export interface ConversionParams {
  sizePreset: string;
  width: number | null;
  height: number | null;
  usePercent: boolean;
  percent: number | null;
  encoder: string;
  fps: number;
  quality: number;
  loop: boolean;
  outputMode: "sourceDir" | "customDir" | "downloadsDir";
  customOutputDir: string | null;
  inPointSeconds: number;
  outPointSeconds: number;
  /** 任务快照用；表单侧通常取自 AppSettings.defaultOutputFormat */
  outputFormat?: OutputFormat;
}

export type SizeIntentFields = Pick<
  ConversionParams,
  "sizePreset" | "width" | "height" | "usePercent" | "percent"
>;

export const defaultConversionParams: ConversionParams = {
  sizePreset: "width600",
  width: 600,
  height: null,
  usePercent: false,
  percent: null,
  encoder: "ffmpeg-gifski",
  fps: 20,
  quality: 80,
  loop: true,
  outputMode: "sourceDir",
  customOutputDir: null,
  inPointSeconds: 0,
  outPointSeconds: 60,
  outputFormat: "gif",
};
