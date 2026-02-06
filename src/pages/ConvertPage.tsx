/** Convert page: upload + 转换设置 (FR-001, FR-009, US2, US3) — params 与后端 TaskParamsPayload 对齐 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faList, faPlus, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  usePendingVideosStore,
  useCurrentPageStore,
  useTasksStore,
  persistTasks,
} from "../stores";
import { useAddVideos } from "../hooks/useAddVideos";
import UploadArea from "../components/UploadArea";
import PendingVideoList from "../components/PendingVideoList";
import VideoPreview from "../components/VideoPreview";
import SizeSettings from "../components/SizeSettings";
import RenderSettings from "../components/RenderSettings";
import OutputSettings from "../components/OutputSettings";
import { defaultConversionParams, type ConversionParams } from "../types";
import { defaultPresetForVideoWidth, WIDTH_PRESET_TO_PX } from "../constants/sizePresets";
import type { ConversionTask } from "../stores";
import { logger } from "../lib/logger";

function outputPathFor(sourcePath: string, params: ConversionParams): string {
  const base = sourcePath.replace(/\.[^.]+$/, "") + ".gif";
  if (params.outputMode === "customDir" && params.customOutputDir) {
    const dir = params.customOutputDir.replace(/[/\\]+$/, "");
    return `${dir}/${base.split(/[/\\]/).pop() ?? "output.gif"}`;
  }
  return base;
}

/** 与后端 TaskParamsPayload 对齐：inPointSeconds, outPointSeconds, width (u32), fps, quality, outputPath */
function buildPayloadParams(
  sourcePath: string,
  params: ConversionParams,
  outPointSecondsClamped: number
) {
  const width = Math.max(1, Math.min(4096, params.width ?? 600));
  return {
    inPointSeconds: params.inPointSeconds,
    outPointSeconds: outPointSecondsClamped,
    width,
    fps: params.fps,
    quality: params.quality,
    outputPath: outputPathFor(sourcePath, params),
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
  const { addPaths, pickAndAdd, importDialog } = useAddVideos();
  const isUploadPhase = videos.length === 0;
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [applyToAll, setApplyToAll] = useState(false);

  const [params, setParams] = useState<ConversionParams>(() => ({
    ...defaultConversionParams,
    sizePreset: "width600",
  }));
  const [inPointSeconds, setInPointSeconds] = useState(defaultConversionParams.inPointSeconds);
  const [outPointSeconds, setOutPointSeconds] = useState(defaultConversionParams.outPointSeconds);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);

  const previewVideo =
    (selectedVideoId ? videos.find((v) => v.id === selectedVideoId) : null) ?? videos[0] ?? null;

  const formParams = applyToAll ? params : (previewVideo?.params ?? defaultConversionParams);
  const formInPoint = applyToAll ? inPointSeconds : (previewVideo?.params.inPointSeconds ?? 0);
  const formOutPoint = applyToAll ? outPointSeconds : (previewVideo?.params.outPointSeconds ?? 60);

  const hasOutOfRangeUnified = videos.some(
    (v) => v.durationSeconds != null && outPointSeconds > v.durationSeconds
  );

  /** 仅在独立模式下预览视频切换时同步默认入出点。勾选「应用到所有」后不重置，保持用户设置的统一出入点。 */
  useEffect(() => {
    if (applyToAll || !previewVideo) return;
    const dur = previewVideo.durationSeconds ?? 60;
    setInPointSeconds(0);
    setOutPointSeconds(dur);
  }, [applyToAll, previewVideo?.sourcePath]);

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
      const outSec = applyToAll ? outPointSeconds : v.params.outPointSeconds;
      const warn = v.durationSeconds != null && outSec > v.durationSeconds;
      setWarning(v.id, warn);
    });
  }, [videos, applyToAll, outPointSeconds, setWarning]);

  useEffect(() => {
    if (!applyToAll || previewVideo?.sourceWidth == null) return;
    const preset = defaultPresetForVideoWidth(previewVideo.sourceWidth);
    const w = WIDTH_PRESET_TO_PX[preset];
    setParams((p) => {
      if (p.sizePreset !== defaultConversionParams.sizePreset) return p;
      if (p.sizePreset === preset) return p;
      return { ...p, sizePreset: preset, width: w ?? p.width, height: w != null ? null : p.height };
    });
  }, [applyToAll, previewVideo?.sourceWidth]);

  const handleParamsChange = useCallback(
    (patch: Partial<ConversionParams>) => {
      if (applyToAll) {
        setParams((p) => ({ ...p, ...patch }));
        if (patch.inPointSeconds != null) setInPointSeconds(patch.inPointSeconds);
        if (patch.outPointSeconds != null) setOutPointSeconds(patch.outPointSeconds);
      } else if (previewVideo) {
        updateVideoParams(previewVideo.id, patch);
      }
    },
    [applyToAll, previewVideo, updateVideoParams]
  );

  const handleInPointChange = useCallback(
    (v: number) => {
      if (applyToAll) setInPointSeconds(v);
      else if (previewVideo) updateVideoParams(previewVideo.id, { inPointSeconds: v });
    },
    [applyToAll, previewVideo, updateVideoParams]
  );
  const handleOutPointChange = useCallback(
    (v: number) => {
      if (applyToAll) setOutPointSeconds(v);
      else if (previewVideo) updateVideoParams(previewVideo.id, { outPointSeconds: v });
    },
    [applyToAll, previewVideo, updateVideoParams]
  );

  const handleApplyToAllChange = useCallback(
    (next: boolean) => {
      if (next) {
        if (previewVideo) {
          setParams(previewVideo.params);
          setInPointSeconds(previewVideo.params.inPointSeconds);
          setOutPointSeconds(previewVideo.params.outPointSeconds);
        }
        setApplyToAll(true);
      } else {
        videos.forEach((v) => {
          const maxDur = v.durationSeconds ?? outPointSeconds;
          const outClamped = Math.min(outPointSeconds, maxDur);
          const inClamped = Math.min(inPointSeconds, Math.max(0, outClamped - 0.01));
          updateVideoParams(v.id, {
            ...params,
            inPointSeconds: inClamped,
            outPointSeconds: outClamped,
          });
        });
        setApplyToAll(false);
      }
    },
    [previewVideo, videos, params, inPointSeconds, outPointSeconds, updateVideoParams]
  );

  const handleStartConversion = useCallback(async () => {
    const now = Date.now();
    const tasks: ConversionTask[] = videos.map((v) => {
      const fullParams = applyToAll
        ? { ...params, inPointSeconds, outPointSeconds }
        : v.params;
      const outSec =
        v.durationSeconds != null
          ? Math.min(fullParams.outPointSeconds, v.durationSeconds)
          : fullParams.outPointSeconds;
      return {
        id: crypto.randomUUID(),
        sourcePath: v.sourcePath,
        displayName: v.displayName,
        fileSize: v.fileSize,
        thumbnailUrl: v.thumbnailUrl,
        params: { ...fullParams, outPointSeconds: outSec },
        status: "running" as const,
        progressPercent: 0,
        progressMessage: "等待中",
        resultPath: null,
        errorLog: null,
        createdAt: now,
        updatedAt: now,
      };
    });
    const payload = tasks.map((t) => ({
      id: t.id,
      sourcePath: t.sourcePath,
      params: buildPayloadParams(t.sourcePath, t.params, t.params.outPointSeconds),
    }));
    try {
      logger.info("start_conversion", { taskCount: payload.length, payload });
      await invoke("start_conversion", { tasks: payload });
      addTasks(tasks);
      await persistTasks();
      clearPending();
      setPage("queue");
    } catch (e) {
      logger.error("start_conversion failed", e);
    }
  }, [videos, applyToAll, params, inPointSeconds, outPointSeconds, addTasks, clearPending, setPage]);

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
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      setIsDraggingOver(false);
      if (!e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      const files = e.dataTransfer.files;
      const paths = files?.length
        ? Array.from(files)
            .map((f) => (f as File & { path?: string }).path)
            .filter((p): p is string => !!p)
        : [];
      if (paths.length > 0) {
        void addPaths(paths);
      }
    },
    [addPaths]
  );

  return (
    <div className="relative flex h-full flex-col overflow-hidden p-4">
      {isUploadPhase ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <UploadArea />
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
                    applyToAll={applyToAll}
                    onApplyToAllChange={handleApplyToAllChange}
                    trailing={
                      <span className="text-sm">
                        <span style={{ color: "var(--content-color)" }}>{t("convert.finalGifDuration")} </span>
                        <span className="tabular-nums" style={{ color: "var(--content-color)" }}>
                          {Math.round((formOutPoint - formInPoint) * 10) / 10} {t("convert.seconds")}
                        </span>
                      </span>
                    }
                  />
                </div>
                <div
                  className="flex shrink-0 items-end gap-4 border-t pt-4"
                  style={{ borderColor: "var(--split-color)" }}
                >
                  <div className="min-w-0 flex-1">
                    <OutputSettings params={formParams} onChange={handleParamsChange} />
                  </div>
                  <button
                    type="button"
                    onClick={handleStartConversion}
                    className="primary-color h-10 shrink-0 rounded-lg px-4 py-2 text-sm font-medium"
                  >
                    {t("convert.startConversion")}
                  </button>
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
                  {applyToAll && (videos.length > 1 || hasOutOfRangeUnified) && (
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
