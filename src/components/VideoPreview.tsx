/** Video preview: play/pause, volume (default mute), seek bar with in/out points (T018, T019, FR-003) */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { secondsToTimecode, timecodeToSeconds } from "../utils/timecode";
import { logger } from "../lib/logger";

export interface VideoPreviewProps {
  /** Local file path; empty = no video / unsupported */
  videoPath: string;
  durationSeconds: number | null;
  inPointSeconds: number;
  outPointSeconds: number;
  onInPointChange: (seconds: number) => void;
  onOutPointChange: (seconds: number) => void;
  /** 帧率，用于时间码与逐帧步进（1 帧 = 1/fps 秒） */
  fps?: number;
  /** When format cannot be previewed */
  onUnsupported?: () => void;
}

const DEFAULT_FPS = 30;

export default function VideoPreview({
  videoPath,
  durationSeconds,
  inPointSeconds,
  outPointSeconds,
  onInPointChange,
  onOutPointChange,
  fps = DEFAULT_FPS,
  onUnsupported,
}: VideoPreviewProps) {
  const { t } = useTranslation();
  const frameSec = 1 / Math.max(1, fps);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const [, setLoaded] = useState(false);
  const showHours = (durationSeconds ?? 0) >= 3600;
  const [inTimecodeDisplay, setInTimecodeDisplay] = useState(() =>
    secondsToTimecode(inPointSeconds, fps, showHours)
  );
  const [outTimecodeDisplay, setOutTimecodeDisplay] = useState(() =>
    secondsToTimecode(outPointSeconds, fps, showHours)
  );

  useEffect(() => {
    setInTimecodeDisplay(secondsToTimecode(inPointSeconds, fps, showHours));
  }, [inPointSeconds, fps, showHours]);
  useEffect(() => {
    setOutTimecodeDisplay(secondsToTimecode(outPointSeconds, fps, showHours));
  }, [outPointSeconds, fps, showHours]);

  const durationSec = durationSeconds ?? duration;
  const maxSec = durationSec > 0 ? durationSec : 100;

  const [zoomLevel, setZoomLevel] = useState(1);
  const zoomMin = 1;
  const zoomMax = maxSec > 0 ? maxSec / Math.max(0.5, 2 * frameSec) : 1;
  const viewCenter = (inPointSeconds + outPointSeconds) / 2;
  const viewRange = maxSec / zoomLevel;
  const viewStart = Math.max(0, viewCenter - viewRange / 2);
  const viewEnd = Math.min(maxSec, viewCenter + viewRange / 2);
  const viewSpan = Math.max(0, viewEnd - viewStart);

  const videoSrc = videoPath ? (() => { try { return convertFileSrc(videoPath); } catch { return ""; } })() : "";

  // 换源时用入点作初始光标；勿依赖 inPointSeconds 变化以免拖手柄时抢 seek
  const initialInRef = useRef(inPointSeconds);
  initialInRef.current = inPointSeconds;

  useEffect(() => {
    setError(false);
    setLoaded(false);
    setCurrentTime(Math.max(0, initialInRef.current));
    setDuration(0);
    setZoomLevel(1);
    logger.info("video-preview: source changed", {
      videoPath,
      inPointSeconds: initialInRef.current,
    });
  }, [videoPath]);

  const handleLoadedMetadata = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      setDuration(v.duration);
      setLoaded(true);
      setError(false);
      const t = Math.max(0, Math.min(initialInRef.current, v.duration || 0));
      v.currentTime = t;
      setCurrentTime(t);
      logger.info("video-preview: loadedmetadata", {
        videoPath,
        duration: v.duration,
        seekToIn: t,
        videoWidth: v.videoWidth,
        videoHeight: v.videoHeight,
        readyState: v.readyState,
      });
    }
  }, [videoPath]);

  const clampInPoint = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(sec, maxSec));
      const maxIn = Math.max(0, outPointSeconds - frameSec);
      return Math.min(clamped, maxIn);
    },
    [maxSec, outPointSeconds, frameSec]
  );

  const clampOutPoint = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, Math.min(sec, maxSec));
      const minOut = Math.min(maxSec, inPointSeconds + frameSec);
      return Math.max(clamped, minOut);
    },
    [maxSec, inPointSeconds, frameSec]
  );

  const handleError = useCallback(() => {
    const v = videoRef.current;
    const mediaError = v?.error;
    logger.error("video-preview: media error", {
      videoPath,
      currentSrc: v?.currentSrc,
      readyState: v?.readyState,
      networkState: v?.networkState,
      errorCode: mediaError?.code,
      errorMessage: mediaError?.message,
    });
    setError(true);
    setLoaded(false);
    onUnsupported?.();
  }, [onUnsupported, videoPath]);

  const handleTimeUpdate = useCallback(() => {
    const v = videoRef.current;
    if (v) setCurrentTime(v.currentTime);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => setPlaying(false));
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  }, []);

  const setInPoint = useCallback(() => {
    const v = videoRef.current;
    const t = v ? v.currentTime : currentTime;
    onInPointChange(clampInPoint(t));
  }, [currentTime, clampInPoint, onInPointChange]);

  const setOutPoint = useCallback(() => {
    const v = videoRef.current;
    const t = v ? v.currentTime : currentTime;
    onOutPointChange(clampOutPoint(t));
  }, [currentTime, clampOutPoint, onOutPointChange]);

  const seek = useCallback((seconds: number) => {
    const v = videoRef.current;
    if (v) {
      v.currentTime = Math.max(0, Math.min(seconds, v.duration || maxSec));
      setCurrentTime(v.currentTime);
    }
  }, [maxSec]);

  const stepInPointBack = useCallback(() => {
    onInPointChange(clampInPoint(inPointSeconds - frameSec));
  }, [inPointSeconds, frameSec, clampInPoint, onInPointChange]);

  const stepInPointFwd = useCallback(() => {
    onInPointChange(clampInPoint(inPointSeconds + frameSec));
  }, [inPointSeconds, frameSec, clampInPoint, onInPointChange]);

  const stepOutPointBack = useCallback(() => {
    onOutPointChange(clampOutPoint(outPointSeconds - frameSec));
  }, [outPointSeconds, frameSec, clampOutPoint, onOutPointChange]);

  const stepOutPointFwd = useCallback(() => {
    onOutPointChange(clampOutPoint(outPointSeconds + frameSec));
  }, [outPointSeconds, frameSec, clampOutPoint, onOutPointChange]);

  const applyInPointFromTimecode = useCallback(
    (raw: string) => {
      const sec = timecodeToSeconds(raw, fps);
      if (!Number.isNaN(sec)) {
        onInPointChange(clampInPoint(sec));
      }
    },
    [fps, clampInPoint, onInPointChange]
  );

  const applyOutPointFromTimecode = useCallback(
    (raw: string) => {
      const sec = timecodeToSeconds(raw, fps);
      if (!Number.isNaN(sec)) {
        onOutPointChange(clampOutPoint(sec));
      }
    },
    [fps, clampOutPoint, onOutPointChange]
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<"in" | "out" | null>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  const secToPct = useCallback(
    (sec: number) => (viewSpan > 0 ? ((sec - viewStart) / viewSpan) * 100 : 0),
    [viewStart, viewSpan]
  );
  const pctToSec = useCallback(
    (pct: number) => viewStart + (pct / 100) * viewSpan,
    [viewStart, viewSpan]
  );

  const trackRectToSec = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
      return pctToSec(pct);
    },
    [pctToSec]
  );

  const trackRectToPct = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        setZoomLevel((z) => Math.min(zoomMax, z * 1.2));
      } else if (e.deltaY > 0) {
        setZoomLevel((z) => Math.max(zoomMin, z / 1.2));
      }
    },
    [zoomMax]
  );

  const handleTrackClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (dragging) return;
      const sec = trackRectToSec(e.clientX);
      seek(sec);
    },
    [dragging, trackRectToSec, seek]
  );

  useEffect(() => {
    if (dragging === null) return;
    const handleMove = (e: MouseEvent) => {
      const sec = trackRectToSec(e.clientX);
      if (dragging === "in") {
        onInPointChange(clampInPoint(sec));
      } else {
        onOutPointChange(clampOutPoint(sec));
      }
    };
    const handleUp = () => setDragging(null);
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [
    dragging,
    trackRectToSec,
    clampInPoint,
    clampOutPoint,
    onInPointChange,
    onOutPointChange,
  ]);

  const inPct = secToPct(inPointSeconds);
  const outPct = secToPct(outPointSeconds);
  const currentPct = secToPct(currentTime);
  const rangeLeft = Math.min(inPct, outPct);
  const rangeRight = Math.max(inPct, outPct);
  const clampedLeft = Math.max(0, Math.min(100, rangeLeft));
  const clampedRight = Math.max(0, Math.min(100, rangeRight));
  const rangeWidth = Math.max(0, clampedRight - clampedLeft);
  const showInHandle = inPct >= 0 && inPct <= 100;
  const showOutHandle = outPct >= 0 && outPct <= 100;
  const showCurrent = currentPct >= 0 && currentPct <= 100;
  const rangeStart = Math.min(inPointSeconds, outPointSeconds);
  const rangeEnd = Math.max(inPointSeconds, outPointSeconds);
  const isCursorInRange = currentTime >= rangeStart && currentTime <= rangeEnd;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    v.addEventListener("pause", onPause);
    v.addEventListener("play", onPlay);
    return () => {
      v.removeEventListener("pause", onPause);
      v.removeEventListener("play", onPlay);
    };
  }, [videoSrc]);

  /** 窗口隐藏到托盘时暂停预览，避免解码器在后台常驻占用资源；重新显示时不自动恢复播放 */
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{ visible: boolean }>("window-visibility", (e) => {
      if (!e.payload.visible) {
        videoRef.current?.pause();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      if (!videoPath || !videoRef.current) return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          seek(Math.max(0, currentTime - frameSec));
          break;
        case "ArrowRight":
          e.preventDefault();
          seek(Math.min(maxSec, currentTime + frameSec));
          break;
        case "i":
        case "I":
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            setInPoint();
          }
          break;
        case "o":
        case "O":
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            setOutPoint();
          }
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [videoPath, currentTime, maxSec, frameSec, togglePlay, setInPoint, setOutPoint, seek]);

  if (!videoPath) {
    return (
      <div
        className="flex aspect-video items-center justify-center rounded border"
        style={{
          borderColor: "var(--split-color)",
          backgroundColor: "var(--block-color)",
          color: "var(--desc-color)",
        }}
      >
        {t("convert.selectVideo")}
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 rounded border p-4"
        style={{ borderColor: "var(--split-color)", backgroundColor: "var(--solid-block-color)" }}
      >
        <p className="desc text-sm">{t("convert.unsupportedHint")}</p>
        {onUnsupported && (
          <button type="button" onClick={onUnsupported} className="rounded border px-2 py-1 text-xs" style={{ borderColor: "var(--split-color)" }}>
            {t("convert.addAnyway")}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded border" style={{ borderColor: "var(--split-color)" }}>
      <div className="relative mx-auto h-[360px] w-[640px] shrink-0 bg-black">
        {videoSrc ? (
          <video
            ref={videoRef}
            src={videoSrc}
            className="h-full w-full object-contain object-center"
            muted={muted}
            playsInline
            onLoadedMetadata={handleLoadedMetadata}
            onCanPlay={() => logger.debug("video-preview: canplay", { videoPath })}
            onLoadedData={() => logger.debug("video-preview: loadeddata", { videoPath })}
            onWaiting={() => logger.debug("video-preview: waiting", { videoPath })}
            onStalled={() => logger.warn("video-preview: stalled", { videoPath })}
            onError={handleError}
            onTimeUpdate={handleTimeUpdate}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center desc">{t("convert.loading")}</div>
        )}
        <div
          className="absolute bottom-1 left-1 flex gap-1"
          style={{ position: "absolute", bottom: "0.25rem", left: "0.25rem" }}
        >
          <button
            type="button"
            onClick={togglePlay}
            className="video-overlay-btn rounded bg-black/60 px-2 py-1 text-white hover:bg-black/80"
            aria-label={playing ? t("convert.pause") : t("convert.play")}
          >
            {playing ? "⏸" : "▶"}
          </button>
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            className="video-overlay-btn rounded bg-black/60 px-2 py-1 text-white hover:bg-black/80"
            aria-label={muted ? t("convert.unmute") : t("convert.mute")}
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
        <div
          className="absolute bottom-1 right-1 rounded bg-black/60 px-2 py-1 font-mono text-white tabular-nums text-sm"
          style={{ bottom: "0.25rem", right: "0.25rem" }}
          aria-hidden
        >
          {secondsToTimecode(currentTime, fps, showHours)}
        </div>
      </div>
      <div className="px-1 pb-1">
        <div
          ref={trackRef}
          role="slider"
          aria-label={t("convert.timeline")}
          aria-valuemin={0}
          aria-valuemax={maxSec}
          aria-valuenow={currentTime}
          tabIndex={0}
          onClick={handleTrackClick}
          onWheel={handleWheel}
          onMouseMove={(e) => {
            const pct = trackRectToPct(e.clientX);
            setHoverPct(pct);
            setHoverSec(pctToSec(pct));
          }}
          onMouseLeave={() => {
            setHoverPct(null);
            setHoverSec(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              seek(Math.max(0, currentTime - frameSec));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              seek(Math.min(maxSec, currentTime + frameSec));
            }
          }}
          className="relative h-6 w-full cursor-pointer select-none rounded"
          style={{ backgroundColor: "var(--button-color)" }}
        >
          {hoverPct != null && hoverSec != null && (
            <div
              className="absolute -top-8 z-20"
              style={{
                left: `${hoverPct}%`,
                transform: "translateX(-50%)",
                whiteSpace: "nowrap",
              }}
            >
              <div className="relative rounded bg-black/70 px-2 py-0.5 text-xs text-white shadow-lg">
                {secondsToTimecode(hoverSec, fps, showHours)}
                <span
                  className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2"
                  style={{
                    borderLeft: "5px solid transparent",
                    borderRight: "5px solid transparent",
                    borderTop: "6px solid rgba(0,0,0,0.7)",
                  }}
                />
              </div>
            </div>
          )}
          <div
            className="absolute inset-y-0 rounded"
            style={{
              backgroundColor: "var(--primary-color)",
              left: `${clampedLeft}%`,
              width: `${rangeWidth}%`,
            }}
          />
          <div
            className={`absolute top-0 h-full w-0.5 shadow-md timeline-cursor ${isCursorInRange ? "in-range" : "out-range"}`}
            style={{
              left: `${currentPct}%`,
              transform: "translateX(-50%)",
              display: showCurrent ? "block" : "none",
            }}
          />
          <div
            role="button"
            tabIndex={0}
            aria-label={t("convert.inPoint")}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragging("in");
            }}
            className="absolute top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-blue-600 bg-white dark:bg-gray-100"
            style={{
              left: `${inPct}%`,
              transform: "translate(-50%, -50%)",
              display: showInHandle ? "block" : "none",
              pointerEvents: showInHandle ? "auto" : "none",
            }}
          />
          <div
            role="button"
            tabIndex={0}
            aria-label={t("convert.outPoint")}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragging("out");
            }}
            className="absolute top-1/2 z-10 h-4 w-4 -translate-y-1/2 cursor-ew-resize rounded-full border-2 border-blue-600 bg-white dark:bg-gray-100"
            style={{
              left: `${outPct}%`,
              transform: "translate(-50%, -50%)",
              display: showOutHandle ? "block" : "none",
              pointerEvents: showOutHandle ? "auto" : "none",
            }}
          />
        </div>
        <div
          className="mt-1 flex shrink-0 flex-nowrap items-center justify-start gap-x-2 overflow-x-auto text-xs"
          style={{ color: "var(--content-color)" }}
        >
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={stepInPointBack}
              aria-label={t("convert.inPointPrevFrame")}
            >
              &lt;
            </button>
            <input
              type="text"
              placeholder={showHours ? "00:00:00:00" : "00:00:00"}
              value={inTimecodeDisplay}
              onChange={(e) => setInTimecodeDisplay(e.target.value)}
              onBlur={() => applyInPointFromTimecode(inTimecodeDisplay)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              title={t("convert.inPointTimecode")}
              style={{ width: showHours ? "14ch" : "11ch", minWidth: showHours ? "14ch" : "11ch", maxWidth: showHours ? "14ch" : "11ch" }}
              className="shrink-0 font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={stepInPointFwd}
              aria-label={t("convert.inPointNextFrame")}
            >
              &gt;
            </button>
          </span>
          <button type="button" onClick={setInPoint} className="shrink-0">
            {t("convert.setInPoint")}
          </button>
          <button type="button" onClick={setOutPoint} className="shrink-0">
            {t("convert.setOutPoint")}
          </button>
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={stepOutPointBack}
              aria-label={t("convert.outPointPrevFrame")}
            >
              &lt;
            </button>
            <input
              type="text"
              placeholder={showHours ? "00:00:00:00" : "00:00:00"}
              value={outTimecodeDisplay}
              onChange={(e) => setOutTimecodeDisplay(e.target.value)}
              onBlur={() => applyOutPointFromTimecode(outTimecodeDisplay)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              title={t("convert.outPointTimecode")}
              style={{ width: showHours ? "14ch" : "11ch", minWidth: showHours ? "14ch" : "11ch", maxWidth: showHours ? "14ch" : "11ch" }}
              className="shrink-0 font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={stepOutPointFwd}
              aria-label={t("convert.outPointNextFrame")}
            >
              &gt;
            </button>
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.min(zoomMax, z * 1.2))}
              aria-label={t("convert.zoomIn")}
              title={t("convert.zoomIn")}
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.max(zoomMin, z / 1.2))}
              aria-label={t("convert.zoomOut")}
              title={t("convert.zoomOut")}
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              aria-label={t("convert.zoomReset")}
              title={t("convert.zoomReset")}
            >
              ⟲
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
