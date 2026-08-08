/** 下载任务卡片 — 风格对齐转换队列 TaskList */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faVideo, faXmark } from "@fortawesome/free-solid-svg-icons";
import type { DownloadTask, DownloadTaskStatus, VideoQuality } from "../types/bili";
import { qualityLabelFromQn } from "../types/bili";

interface Props {
  task: DownloadTask;
  onOpenConvert: (task: DownloadTask) => void;
  onDeleteCache: (task: DownloadTask) => void;
  onRemove: (task: DownloadTask) => void;
  onContinueSuspended?: (task: DownloadTask) => void;
}

function statusLabelKey(status: DownloadTaskStatus): string {
  switch (status) {
    case "suspended":
      return "download.statusSuspended";
    case "queued":
      return "download.statusQueued";
    case "downloading":
      return "download.statusDownloading";
    case "paused":
      return "download.statusPaused";
    case "completed":
      return "download.statusCompleted";
    case "failed":
      return "download.statusFailed";
    case "cancelled":
      return "download.statusCancelled";
    case "cleared":
      return "download.statusCleared";
    default:
      return "download.statusQueued";
  }
}

function cardStyle(status: DownloadTaskStatus): {
  borderColor: string;
  backgroundColor: string;
} {
  switch (status) {
    case "downloading":
      return {
        borderColor: "rgba(34, 197, 94, 0.75)",
        backgroundColor: "rgba(34, 197, 94, 0.08)",
      };
    case "paused":
    case "suspended":
      return {
        borderColor: "rgba(250, 204, 21, 0.78)",
        backgroundColor: "rgba(250, 204, 21, 0.1)",
      };
    case "failed":
      return {
        borderColor: "rgba(248, 113, 113, 0.78)",
        backgroundColor: "rgba(248, 113, 113, 0.08)",
      };
    default:
      return {
        borderColor: "rgba(148, 163, 184, 0.58)",
        backgroundColor: "var(--button-color)",
      };
  }
}

export default function DownloadTaskCard({
  task,
  onOpenConvert,
  onDeleteCache,
  onRemove,
  onContinueSuspended,
}: Props) {
  const { t } = useTranslation();
  const [redownloadQn, setRedownloadQn] = useState<number>(task.targetQn);
  const [qualities, setQualities] = useState<VideoQuality[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [thumb, setThumb] = useState<string | null>(task.coverUrl ?? null);

  const qn = task.effectiveQn ?? task.targetQn;
  const qualityText = qualityLabelFromQn(qn);

  useEffect(() => {
    let cancelled = false;
    const preferLocal = Boolean(task.localPath) && task.status !== "cleared";

    const loadLocal = async () => {
      if (!task.localPath) return null;
      try {
        const r = await invoke<{ thumbnailDataUrl: string }>("get_video_thumbnail", {
          path: task.localPath,
        });
        return r.thumbnailDataUrl;
      } catch {
        return null;
      }
    };

    const cover =
      task.coverUrl && /^https?:\/\//i.test(task.coverUrl)
        ? task.coverUrl.replace(/^http:\/\//i, "https://")
        : null;

    void (async () => {
      if (preferLocal) {
        const local = await loadLocal();
        if (cancelled) return;
        if (local) {
          setThumb(local);
          return;
        }
      }
      if (cancelled) return;
      if (cover) {
        setThumb(cover);
        return;
      }
      if (!preferLocal) {
        const local = await loadLocal();
        if (!cancelled) setThumb(local);
      } else if (!cancelled) {
        setThumb(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [task.coverUrl, task.localPath, task.status, task.id]);

  const loadQualities = async () => {
    try {
      const r = await invoke<{ qualities: VideoQuality[] }>("bili_list_qualities", {
        payload: { bvid: task.bvid, cid: task.cid },
      });
      const list = r.qualities ?? [];
      setQualities(list);
      if (!list.length) return;
      const prefer = task.effectiveQn ?? task.targetQn;
      const match = list.find((q) => q.qn === prefer);
      setRedownloadQn(match?.qn ?? list[0].qn);
    } catch {
      setQualities([]);
    }
  };

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  const style = cardStyle(task.status);
  const busySpin = task.status === "downloading" || task.status === "queued";

  return (
    <li className="group flex flex-col gap-1 rounded-lg border p-2 transition-colors" style={style}>
      <div className="flex items-center gap-2">
        <div
          className="h-10 w-16 shrink-0 overflow-hidden rounded"
          style={{ backgroundColor: "var(--button-color)" }}
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className="h-full w-full object-cover"
              onError={() => setThumb(null)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs desc">
              <FontAwesomeIcon icon={faVideo} style={{ color: "var(--desc-color)" }} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" style={{ color: "var(--content-color)" }}>
            {task.title || task.bvid}
          </p>
          <p className="desc truncate text-xs">
            {task.bvid} · P{task.page} · {qualityText}
          </p>
          {(task.status === "downloading" ||
            task.status === "paused" ||
            task.status === "queued") && (
            <div
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--button-color)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${Math.max(0, Math.min(100, task.progressPercent))}%`,
                  backgroundColor: "var(--primary-color)",
                }}
              />
            </div>
          )}
        </div>
        <div className="ml-1 flex shrink-0 items-center gap-1.5">
          <span className="desc flex items-center gap-1 text-xs">
            {busySpin ? <FontAwesomeIcon icon={faSpinner} className="animate-spin" /> : null}
            {t(statusLabelKey(task.status))}
            {task.status === "downloading" || task.status === "paused"
              ? ` ${Math.round(task.progressPercent)}%`
              : ""}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => onRemove(task)}
            className="rounded p-1 opacity-0 transition group-hover:opacity-100"
            style={{ color: "var(--content-color)" }}
            aria-label={t("download.remove")}
            title={t("download.remove")}
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      </div>

      {task.progressMessage &&
      task.status !== "completed" &&
      task.status !== "cleared" ? (
        <p className="desc truncate pl-[4.5rem] text-xs">{task.progressMessage}</p>
      ) : null}
      {task.errorLog ? (
        <p className="pl-[4.5rem] text-xs" style={{ color: "var(--danger-color, #c44)" }}>
          {task.errorLog}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5 pl-[4.5rem]">
        {task.status === "downloading" || task.status === "queued" ? (
          <button
            type="button"
            disabled={busy}
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() =>
              void act(() => invoke("bili_download_pause", { payload: { taskId: task.id } }))
            }
          >
            {t("download.pause")}
          </button>
        ) : null}
        {task.status === "paused" ? (
          <button
            type="button"
            disabled={busy}
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() =>
              void act(() => invoke("bili_download_resume", { payload: { taskId: task.id } }))
            }
          >
            {t("download.resume")}
          </button>
        ) : null}
        {["queued", "downloading", "paused", "suspended", "failed"].includes(task.status) ? (
          <button
            type="button"
            disabled={busy}
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() =>
              void act(() => invoke("bili_download_cancel", { payload: { taskId: task.id } }))
            }
          >
            {t("download.cancel")}
          </button>
        ) : null}
        {task.status === "suspended" && onContinueSuspended ? (
          <button
            type="button"
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => onContinueSuspended(task)}
          >
            {t("download.continueSuspended")}
          </button>
        ) : null}
        {task.status === "completed" && task.localPath ? (
          <>
            <button
              type="button"
              className="rounded border px-2 py-0.5 text-xs"
              style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
              onClick={() => onOpenConvert(task)}
            >
              {t("download.openConvert")}
            </button>
            <button
              type="button"
              className="rounded border px-2 py-0.5 text-xs"
              style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
              onClick={() => onDeleteCache(task)}
            >
              {t("bili.deleteCache")}
            </button>
          </>
        ) : null}
        {task.status === "cleared" ? (
          <span className="text-xs desc">{t("download.cacheCleared")}</span>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="rounded border px-2 py-0.5 text-xs"
          style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
          onClick={() => void loadQualities()}
        >
          {t("download.redownload")}
        </button>
      </div>

      {qualities ? (
        <div className="flex flex-wrap items-center gap-2 pl-[4.5rem]">
          <span className="text-xs desc">{t("download.redownloadQuality")}</span>
          <select
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            value={redownloadQn}
            onChange={(e) => setRedownloadQn(Number(e.target.value))}
            aria-label={t("download.redownloadQuality")}
          >
            {qualities.map((q) => (
              <option key={q.qn} value={q.qn}>
                {q.label || qualityLabelFromQn(q.qn)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !qualities.length}
            className="rounded border px-2 py-0.5 text-xs"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() =>
              void act(async () => {
                await invoke("bili_download_redownload", {
                  payload: { taskId: task.id, qn: redownloadQn },
                });
                setQualities(null);
              })
            }
          >
            {t("download.confirmRedownload")}
          </button>
        </div>
      ) : null}
    </li>
  );
}
