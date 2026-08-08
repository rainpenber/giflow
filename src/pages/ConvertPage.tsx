/** Convert page: upload + 转换设置 — WebP 格式 + 双应用到全部（002-webp-apply-split） */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faList, faPlus, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  usePendingVideosStore,
  useCurrentPageStore,
  useTasksStore,
  useAppSettingsStore,
  persistTasks,
} from "../stores";
import { useAddVideos } from "../hooks/useAddVideos";
import UploadArea from "../components/UploadArea";
import PendingVideoList from "../components/PendingVideoList";
import VideoPreview from "../components/VideoPreview";
import SizeSettings from "../components/SizeSettings";
import RenderSettings from "../components/RenderSettings";
import OutputSettings from "../components/OutputSettings";
import SplitConvertButton from "../components/SplitConvertButton";
import {
  defaultConversionParams,
  type ConversionParams,
  type OutputFormat,
  type SizeIntentFields,
} from "../types";
import { defaultPresetForVideoWidth, WIDTH_PRESET_TO_PX } from "../constants/sizePresets";
import type { ConversionTask } from "../stores";
import { logger } from "../lib/logger";
import { pickSizeIntent, resolveOutputSize } from "../lib/sizeResolve";
import { estimateOutputSizeBytes, formatEstimatedSize } from "../lib/estimateOutputSize";

type TimeSnap = { inPointSeconds: number; outPointSeconds: number };

function outputPathFor(
  sourcePath: string,
  params: Pick<ConversionParams, "outputMode" | "customOutputDir">,
  format: OutputFormat
): string {
  const ext = format === "webp" ? ".webp" : ".gif";
  const base = sourcePath.replace(/\.[^.]+$/, "") + ext;
  if (
    (params.outputMode === "customDir" || params.outputMode === "downloadsDir") &&
    params.customOutputDir
  ) {
    const dir = params.customOutputDir.replace(/[/\\]+$/, "");
    return `${dir}/${base.split(/[/\\]/).pop() ?? `output${ext}`}`;
  }
  return base;
}

function buildPayloadParams(
  sourcePath: string,
  params: ConversionParams,
  outPointSecondsClamped: number,
  width: number,
  format: OutputFormat
) {
  return {
    inPointSeconds: params.inPointSeconds,
    outPointSeconds: outPointSecondsClamped,
    width: Math.max(1, Math.min(4096, width)),
    fps: params.fps,
    quality: params.quality,
    outputPath: outputPathFor(sourcePath, params, format),
    outputFormat: format,
    loop: params.loop,
  };
}

export default function ConvertPage() {
  const { t } = useTranslation();
  const videos = usePendingVideosStore((s) => s.videos);
  const clearPending = usePendingVideosStore((s) => s.clear);
  const setWarning = usePendingVideosStore((s) => s.setWarning);
  const updateVideoParams = usePendingVideosStore((s) => s.updateVideoParams);
  const setPage = useCurrentPageStore((s) => s.setPage);
  const addTasks = useTasksStore((s) => s.addTasks);
  const updateTask = useTasksStore((s) => s.updateTask);
  const defaultOutputFormat = useAppSettingsStore((s) => s.settings.defaultOutputFormat);
  const defaultOutputMode = useAppSettingsStore((s) => s.settings.defaultOutputMode);
  const defaultCustomOutputDir = useAppSettingsStore((s) => s.settings.defaultCustomOutputDir);
  const updateSettings = useAppSettingsStore((s) => s.updateSettings);
  const { pickAndAdd, importDialog } = useAddVideos();
  const isUploadPhase = videos.length === 0;
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [applyTimeToAll, setApplyTimeToAll] = useState(false);
  const [applySizeToAll, setApplySizeToAll] = useState(false);
  const [timeSnapshot, setTimeSnapshot] = useState<Map<string, TimeSnap> | null>(null);
  const [sizeSnapshot, setSizeSnapshot] = useState<Map<string, SizeIntentFields> | null>(null);

  const [sharedTime, setSharedTime] = useState<TimeSnap>({
    inPointSeconds: defaultConversionParams.inPointSeconds,
    outPointSeconds: defaultConversionParams.outPointSeconds,
  });
  const [sharedSize, setSharedSize] = useState<SizeIntentFields>(() =>
    pickSizeIntent(defaultConversionParams)
  );
  const [batchParams, setBatchParams] = useState(() => {
    const s = useAppSettingsStore.getState().settings;
    return {
      fps: defaultConversionParams.fps,
      quality: defaultConversionParams.quality,
      loop: defaultConversionParams.loop,
      outputMode: s.defaultOutputMode,
      customOutputDir: s.defaultCustomOutputDir,
    };
  });
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);

  // 设置加载完成后同步默认导出位置（仅在仍等于初始默认时）
  useEffect(() => {
    setBatchParams((b) => {
      if (
        b.outputMode === defaultConversionParams.outputMode &&
        b.customOutputDir === defaultConversionParams.customOutputDir &&
        (defaultOutputMode !== defaultConversionParams.outputMode ||
          defaultCustomOutputDir !== defaultConversionParams.customOutputDir)
      ) {
        return {
          ...b,
          outputMode: defaultOutputMode,
          customOutputDir: defaultCustomOutputDir,
        };
      }
      return b;
    });
  }, [defaultOutputMode, defaultCustomOutputDir]);

  const previewVideo =
    (selectedVideoId ? videos.find((v) => v.id === selectedVideoId) : null) ?? videos[0] ?? null;

  const formInPoint = applyTimeToAll
    ? sharedTime.inPointSeconds
    : (previewVideo?.params.inPointSeconds ?? 0);
  const formOutPoint = applyTimeToAll
    ? sharedTime.outPointSeconds
    : (previewVideo?.params.outPointSeconds ?? 60);

  const formParams: ConversionParams = useMemo(() => {
    const base = previewVideo?.params ?? defaultConversionParams;
    const size = applySizeToAll ? sharedSize : pickSizeIntent(base);
    return {
      ...base,
      ...size,
      ...batchParams,
      inPointSeconds: formInPoint,
      outPointSeconds: formOutPoint,
      outputFormat: defaultOutputFormat,
      encoder: defaultOutputFormat === "webp" ? "ffmpeg-webp" : "ffmpeg-gifski",
    };
  }, [
    previewVideo,
    applySizeToAll,
    sharedSize,
    batchParams,
    formInPoint,
    formOutPoint,
    defaultOutputFormat,
  ]);

  const hasOutOfRangeUnified = videos.some(
    (v) => v.durationSeconds != null && sharedTime.outPointSeconds > v.durationSeconds
  );

  const outputDurationSec = Math.max(0, formOutPoint - formInPoint);
  const estimatedOutputLabel = useMemo(() => {
    const resolved = resolveOutputSize(
      pickSizeIntent(formParams),
      previewVideo?.sourceWidth,
      previewVideo?.sourceHeight
    );
    const bytes = estimateOutputSizeBytes({
      durationSec: outputDurationSec,
      fps: formParams.fps,
      width: resolved.width,
      height: resolved.height,
      quality: formParams.quality,
      format: defaultOutputFormat,
    });
    return formatEstimatedSize(bytes);
  }, [
    outputDurationSec,
    formParams,
    previewVideo?.sourceWidth,
    previewVideo?.sourceHeight,
    defaultOutputFormat,
  ]);

  useEffect(() => {
    if (videos.length === 0) setSelectedVideoId(null);
    else if (selectedVideoId && !videos.some((v) => v.id === selectedVideoId)) {
      setSelectedVideoId(null);
    }
  }, [videos, selectedVideoId]);

  useEffect(() => {
    const unlisten = listen<boolean>("drag-over-window", (e) => {
      setIsDraggingOver(e.payload);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    videos.forEach((v) => {
      const outSec = applyTimeToAll
        ? sharedTime.outPointSeconds
        : v.params.outPointSeconds;
      const warn = v.durationSeconds != null && outSec > v.durationSeconds;
      setWarning(v.id, warn);
    });
  }, [videos, applyTimeToAll, sharedTime.outPointSeconds, setWarning]);

  useEffect(() => {
    if (!applySizeToAll || previewVideo?.sourceWidth == null) return;
    const preset = defaultPresetForVideoWidth(previewVideo.sourceWidth);
    const w = WIDTH_PRESET_TO_PX[preset];
    setSharedSize((p) => {
      if (p.sizePreset !== defaultConversionParams.sizePreset) return p;
      if (p.sizePreset === preset) return p;
      return { ...p, sizePreset: preset, width: w ?? p.width, height: w != null ? null : p.height };
    });
  }, [applySizeToAll, previewVideo?.sourceWidth]);

  const syncSizeToAll = useCallback(
    (size: SizeIntentFields) => {
      videos.forEach((v) => updateVideoParams(v.id, size));
    },
    [videos, updateVideoParams]
  );

  const syncTimeToAll = useCallback(
    (time: TimeSnap) => {
      videos.forEach((v) => updateVideoParams(v.id, time));
    },
    [videos, updateVideoParams]
  );

  const handleParamsChange = useCallback(
    (patch: Partial<ConversionParams>) => {
      const sizeKeys: (keyof SizeIntentFields)[] = [
        "sizePreset",
        "width",
        "height",
        "usePercent",
        "percent",
      ];
      const hasSize = sizeKeys.some((k) => patch[k] !== undefined);
      const hasBatch =
        patch.fps !== undefined ||
        patch.quality !== undefined ||
        patch.loop !== undefined ||
        patch.outputMode !== undefined ||
        patch.customOutputDir !== undefined;

      if (hasBatch) {
        setBatchParams((b) => {
          const next = {
            fps: patch.fps ?? b.fps,
            quality: patch.quality ?? b.quality,
            loop: patch.loop ?? b.loop,
            outputMode: patch.outputMode ?? b.outputMode,
            customOutputDir:
              patch.customOutputDir !== undefined ? patch.customOutputDir : b.customOutputDir,
          };
          if (
            patch.outputMode !== undefined ||
            patch.customOutputDir !== undefined
          ) {
            void updateSettings({
              defaultOutputMode: next.outputMode,
              defaultCustomOutputDir: next.customOutputDir,
            });
          }
          return next;
        });
      }

      if (hasSize) {
        if (applySizeToAll) {
          setSharedSize((s) => {
            const next = { ...s, ...pickSizeIntent({ ...s, ...patch }) };
            syncSizeToAll(next);
            return next;
          });
        } else if (previewVideo) {
          updateVideoParams(previewVideo.id, pickSizeIntent({ ...previewVideo.params, ...patch }));
        }
      }

      if (patch.inPointSeconds != null || patch.outPointSeconds != null) {
        if (applyTimeToAll) {
          setSharedTime((t) => {
            const next = {
              inPointSeconds: patch.inPointSeconds ?? t.inPointSeconds,
              outPointSeconds: patch.outPointSeconds ?? t.outPointSeconds,
            };
            syncTimeToAll(next);
            return next;
          });
        } else if (previewVideo) {
          updateVideoParams(previewVideo.id, {
            ...(patch.inPointSeconds != null ? { inPointSeconds: patch.inPointSeconds } : {}),
            ...(patch.outPointSeconds != null ? { outPointSeconds: patch.outPointSeconds } : {}),
          });
        }
      }
    },
    [
      applySizeToAll,
      applyTimeToAll,
      previewVideo,
      updateVideoParams,
      syncSizeToAll,
      syncTimeToAll,
      updateSettings,
    ]
  );

  const handleInPointChange = useCallback(
    (v: number) => {
      if (applyTimeToAll) {
        setSharedTime((t) => {
          const next = { ...t, inPointSeconds: v };
          syncTimeToAll(next);
          return next;
        });
      } else if (previewVideo) {
        updateVideoParams(previewVideo.id, { inPointSeconds: v });
      }
    },
    [applyTimeToAll, previewVideo, updateVideoParams, syncTimeToAll]
  );

  const handleOutPointChange = useCallback(
    (v: number) => {
      if (applyTimeToAll) {
        setSharedTime((t) => {
          const next = { ...t, outPointSeconds: v };
          syncTimeToAll(next);
          return next;
        });
      } else if (previewVideo) {
        updateVideoParams(previewVideo.id, { outPointSeconds: v });
      }
    },
    [applyTimeToAll, previewVideo, updateVideoParams, syncTimeToAll]
  );

  const handleApplyTimeChange = useCallback(
    (next: boolean) => {
      if (next) {
        const snap = new Map<string, TimeSnap>();
        videos.forEach((v) => {
          snap.set(v.id, {
            inPointSeconds: v.params.inPointSeconds,
            outPointSeconds: v.params.outPointSeconds,
          });
        });
        setTimeSnapshot(snap);
        const seed: TimeSnap = previewVideo
          ? {
              inPointSeconds: previewVideo.params.inPointSeconds,
              outPointSeconds: previewVideo.params.outPointSeconds,
            }
          : sharedTime;
        setSharedTime(seed);
        syncTimeToAll(seed);
        setApplyTimeToAll(true);
      } else {
        if (timeSnapshot) {
          timeSnapshot.forEach((time, id) => updateVideoParams(id, time));
        }
        setTimeSnapshot(null);
        setApplyTimeToAll(false);
      }
    },
    [videos, previewVideo, sharedTime, timeSnapshot, syncTimeToAll, updateVideoParams]
  );

  const handleApplySizeChange = useCallback(
    (next: boolean) => {
      if (next) {
        const snap = new Map<string, SizeIntentFields>();
        videos.forEach((v) => {
          snap.set(v.id, pickSizeIntent(v.params));
        });
        setSizeSnapshot(snap);
        const seed = previewVideo
          ? pickSizeIntent(previewVideo.params)
          : sharedSize;
        setSharedSize(seed);
        syncSizeToAll(seed);
        setApplySizeToAll(true);
      } else {
        if (sizeSnapshot) {
          sizeSnapshot.forEach((size, id) => updateVideoParams(id, size));
        }
        setSizeSnapshot(null);
        setApplySizeToAll(false);
      }
    },
    [videos, previewVideo, sharedSize, sizeSnapshot, syncSizeToAll, updateVideoParams]
  );

  const handleFormatChange = useCallback(
    (format: OutputFormat) => {
      void updateSettings({ defaultOutputFormat: format });
    },
    [updateSettings]
  );

  const handleStartConversion = useCallback(async () => {
    const format = defaultOutputFormat;
    const now = Date.now();
    const tasks: ConversionTask[] = videos.map((v) => {
      const time: TimeSnap = applyTimeToAll
        ? sharedTime
        : {
            inPointSeconds: v.params.inPointSeconds,
            outPointSeconds: v.params.outPointSeconds,
          };
      const sizeIntent = applySizeToAll ? sharedSize : pickSizeIntent(v.params);
      const resolved = resolveOutputSize(sizeIntent, v.sourceWidth, v.sourceHeight);
      const outSec =
        v.durationSeconds != null
          ? Math.min(time.outPointSeconds, v.durationSeconds)
          : time.outPointSeconds;
      const inSec = Math.min(time.inPointSeconds, Math.max(0, outSec - 0.01));
      const fullParams: ConversionParams = {
        ...v.params,
        ...sizeIntent,
        ...batchParams,
        inPointSeconds: inSec,
        outPointSeconds: outSec,
        width: resolved.width,
        height: resolved.height,
        outputFormat: format,
        encoder: format === "webp" ? "ffmpeg-webp" : "ffmpeg-gifski",
      };
      return {
        id: crypto.randomUUID(),
        sourcePath: v.sourcePath,
        displayName: v.displayName,
        fileSize: v.fileSize,
        thumbnailUrl: v.thumbnailUrl,
        params: fullParams,
        status: "running" as const,
        progressPercent: 0,
        progressMessage: t("queue.phase.queued"),
        resultPath: null,
        errorLog: null,
        createdAt: now,
        updatedAt: now,
      };
    });
    const payload = tasks.map((t) => ({
      id: t.id,
      sourcePath: t.sourcePath,
      params: buildPayloadParams(
        t.sourcePath,
        t.params,
        t.params.outPointSeconds,
        t.params.width ?? 600,
        format
      ),
    }));
    try {
      logger.info("start_conversion", { taskCount: payload.length, format, payload });
      // 先入队再 invoke，避免短任务完成事件早于 store 写入而丢失
      addTasks(tasks);
      await persistTasks();
      await invoke("start_conversion", { tasks: payload });
      clearPending();
      setPage("queue");
    } catch (e) {
      logger.error("start_conversion failed", e);
      const msg = e instanceof Error ? e.message : String(e);
      for (const task of tasks) {
        updateTask(task.id, {
          status: "failed",
          progressMessage: msg,
          errorLog: msg,
        });
      }
      void persistTasks();
      setPage("queue");
    }
  }, [
    videos,
    applyTimeToAll,
    applySizeToAll,
    sharedTime,
    sharedSize,
    batchParams,
    defaultOutputFormat,
    addTasks,
    updateTask,
    clearPending,
    setPage,
    t,
  ]);

  const onDragEnter = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      setIsDraggingOver(true);
    }
  }, []);
  const onDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }, []);
  const onDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDraggingOver(false);
  }, []);
  /** 仅清 UI / 阻止默认打开；入库由 useAddVideos 的 files-dropped 统一处理 */
  const onDrop = useCallback((e: React.DragEvent) => {
    setIsDraggingOver(false);
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  return (
    <div className="relative flex h-full flex-col overflow-hidden p-4">
      {isUploadPhase ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <UploadArea
            pickAndAdd={pickAndAdd}
            importDialog={importDialog}
            videoCount={videos.length}
          />
        </div>
      ) : (
        <>
          <div
            className="relative flex min-h-0 flex-1 flex-col overflow-y-auto"
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            {isDraggingOver && (
              <div
                className="absolute inset-0 z-40 flex flex-col items-center justify-center rounded-lg border-2 border-dashed bg-black/50"
                style={{ borderColor: "var(--primary-color)" }}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              >
                <p className="text-lg font-medium" style={{ color: "var(--content-color)" }}>
                  {t("convert.dragHereToAddMore")}
                </p>
              </div>
            )}
            <div className="flex min-h-0 flex-1 gap-4 overflow-visible">
              <section className="flex w-[640px] min-w-[640px] shrink-0 flex-col gap-4 overflow-visible">
                <h3 className="mb-2 shrink-0 text-sm font-semibold" style={{ color: "var(--content-color)" }}>{t("convert.previewInOut")}</h3>
                <div className="shrink-0">
                  <VideoPreview
                    videoPath={previewVideo?.sourcePath ?? ""}
                    durationSeconds={previewVideo?.durationSeconds ?? null}
                    inPointSeconds={formInPoint}
                    outPointSeconds={formOutPoint}
                    onInPointChange={handleInPointChange}
                    onOutPointChange={handleOutPointChange}
                    fps={formParams.fps}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <SizeSettings
                    params={formParams}
                    sourceWidth={previewVideo?.sourceWidth ?? null}
                    sourceHeight={previewVideo?.sourceHeight ?? null}
                    onChange={handleParamsChange}
                  />
                  <RenderSettings
                    params={formParams}
                    onChange={handleParamsChange}
                    applyTimeToAll={applyTimeToAll}
                    onApplyTimeToAllChange={handleApplyTimeChange}
                    applySizeToAll={applySizeToAll}
                    onApplySizeToAllChange={handleApplySizeChange}
                  />
                </div>
                <div
                  className="flex shrink-0 items-end gap-3 border-t pt-3"
                  style={{ borderColor: "var(--split-color)" }}
                >
                  <div className="min-w-0 flex-1">
                    <OutputSettings params={formParams} onChange={handleParamsChange} />
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <p className="text-xs tabular-nums" style={{ color: "var(--desc-color)" }}>
                      {t("convert.finalDurationEstimate", {
                        duration: Math.round(outputDurationSec * 10) / 10,
                        size: estimatedOutputLabel,
                      })}
                    </p>
                    <SplitConvertButton
                      outputFormat={defaultOutputFormat}
                      onStart={() => void handleStartConversion()}
                      onFormatChange={handleFormatChange}
                    />
                  </div>
                </div>
              </section>
              <section
                className="flex w-80 min-h-0 shrink-0 flex-col gap-0.5 rounded-lg border p-3 text-sm"
                style={{ borderColor: "var(--split-color)", maxHeight: "100%" }}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FontAwesomeIcon icon={faList} style={{ color: "var(--content-color)" }} />
                    <h3 className="text-sm font-semibold" style={{ color: "var(--content-color)" }}>{t("convert.pendingList")}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={pickAndAdd}
                    className="primary-color flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-medium"
                  >
                    <FontAwesomeIcon icon={faPlus} style={{ fontSize: "0.7rem" }} />
                    <span>{t("convert.addVideo")}</span>
                  </button>
                </div>
                <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                  {importDialog != null && (
                    <div
                      className="absolute inset-0 z-10 flex items-center justify-center rounded-lg"
                      style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
                      aria-hidden
                    >
                      <span className="text-sm font-medium" style={{ color: "#fff" }}>
                        {t("convert.importing")}
                      </span>
                    </div>
                  )}
                  {applyTimeToAll && (videos.length > 1 || hasOutOfRangeUnified) && (
                    <div className="mb-2 flex flex-col gap-1.5">
                      {videos.length > 1 && (
                        <div
                          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm"
                          style={{
                            backgroundColor: "rgba(234, 179, 8, 0.12)",
                            borderColor: "rgba(234, 179, 8, 0.5)",
                            color: "var(--content-color)",
                          }}
                        >
                          <FontAwesomeIcon
                            icon={faTriangleExclamation}
                            className="mt-0.5 shrink-0"
                            style={{ color: "rgb(202, 138, 4)" }}
                          />
                          <span>{t("convert.cropAppliesAll")}</span>
                        </div>
                      )}
                      {hasOutOfRangeUnified && (
                        <div
                          className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm"
                          style={{
                            backgroundColor: "rgba(234, 179, 8, 0.12)",
                            borderColor: "rgba(234, 179, 8, 0.5)",
                            color: "var(--content-color)",
                          }}
                        >
                          <FontAwesomeIcon
                            icon={faTriangleExclamation}
                            className="mt-0.5 shrink-0"
                            style={{ color: "rgb(202, 138, 4)" }}
                          />
                          <span>{t("convert.outOfRangeWarning")}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <PendingVideoList
                  selectedVideoId={previewVideo?.id ?? null}
                  onSelectVideo={setSelectedVideoId}
                />
                </div>
              </section>
            </div>
          </div>
          {importDialog != null && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center"
              style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
              aria-modal
              aria-labelledby="import-dialog-title"
            >
              <div
                className="mx-4 w-full max-w-sm rounded-lg border p-4 shadow-lg"
                style={{
                  backgroundColor: "var(--solid-block-color)",
                  borderColor: "var(--split-color)",
                }}
              >
                <h2 id="import-dialog-title" className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
                  {t("convert.readingVideos")}
                </h2>
                <p className="desc mt-2 text-sm">
                  {importDialog.done} / {importDialog.total}
                </p>
                <div
                  className="mt-2 h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: "var(--button-color)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${importDialog.total > 0 ? (importDialog.done / importDialog.total) * 100 : 0}%`,
                      backgroundColor: "var(--primary-color)",
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
