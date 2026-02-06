/** 借鉴自 BiliTools：待处理视频列表（Task 卡片风格）— thumbnail、name、size、hover 显示删除，点击卡片切换预览 */
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTriangleExclamation, faVideo, faXmark } from "@fortawesome/free-solid-svg-icons";
import { usePendingVideosStore } from "../stores";
import { secondsToTimecode } from "../utils/timecode";

function formatSize(bytes: number): string {
  if (bytes === 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface PendingVideoListProps {
  selectedVideoId: string | null;
  onSelectVideo: (id: string) => void;
}

export default function PendingVideoList({ selectedVideoId, onSelectVideo }: PendingVideoListProps) {
  const { t } = useTranslation();
  const { videos, remove, clear } = usePendingVideosStore();

  if (videos.length === 0) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <ul
        className="pending-list-scroll flex shrink-0 flex-col gap-1 overflow-y-auto"
        style={{ minHeight: "120px", maxHeight: "550px" }}
      >
        {videos.map((v) => {
          const effectiveSelectedId = selectedVideoId ?? videos[0]?.id ?? null;
          const isSelected = v.id === effectiveSelectedId;
          return (
          <li
            key={v.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelectVideo(v.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectVideo(v.id);
              }
            }}
            className={`group flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 transition-colors hover:opacity-90 ${isSelected ? "pending-card-selected" : ""}`}
            style={{ borderColor: isSelected ? undefined : "var(--split-color)" }}
          >
            <div
              className="h-10 w-16 shrink-0 overflow-hidden rounded"
              style={{ backgroundColor: "var(--button-color)" }}
            >
              {v.thumbnailUrl ? (
                <img src={v.thumbnailUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs desc">
                  <FontAwesomeIcon icon={faVideo} style={{ color: "var(--desc-color)" }} />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" style={{ color: "var(--content-color)" }}>
                {v.displayName}
                {v.warningOutOfRange && (
                  <span className="ml-1" style={{ color: "var(--desc-color)" }} title={t("queue.outPointExceedsDuration")}>
                <FontAwesomeIcon icon={faTriangleExclamation} />
              </span>
                )}
              </p>
              <p className="desc text-xs">
                {formatSize(v.fileSize)}
                {v.durationSeconds != null &&
                  ` · ${secondsToTimecode(v.durationSeconds, 30, v.durationSeconds >= 3600)}`}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                remove(v.id);
              }}
              className="shrink-0 rounded p-1 opacity-0 transition group-hover:opacity-100"
              style={{ color: "var(--content-color)" }}
              aria-label={t("queue.remove")}
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
          </li>
          );
        })}
      </ul>
      <div
        className="mt-auto shrink-0 border-t pt-2"
        style={{ borderColor: "var(--split-color)" }}
      >
        <button
          type="button"
          onClick={() => clear()}
          className="w-full rounded-lg px-2 py-1.5 text-sm"
          style={{
            border: "1px solid var(--split-color)",
            color: "var(--content-color)",
            backgroundColor: "var(--button-color)",
          }}
        >
          清空全部
        </button>
      </div>
    </div>
  );
}
