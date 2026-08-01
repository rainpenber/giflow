/** Completion modal: first successful GIF, single/multiple buttons, click outside does not close (T029, FR-012) */
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import confetti from "canvas-confetti";
import { useAppSettingsStore } from "../stores";
import { logger } from "../lib/logger";
import { copyResultToClipboard } from "../lib/copyResult";

type ConfettiFire = ((options?: object) => Promise<null>) & {
  reset?: () => void;
};

export interface CompletionModalProps {
  open: boolean;
  firstResultPath: string | null;
  batchSize: number;
  onClose: () => void;
  onShowInQueue?: () => void;
}

/** 与契约 open_path(path, kind), copy_image_to_clipboard(path) 对齐 */
export default function CompletionModal({
  open,
  firstResultPath,
  batchSize,
  onClose,
  onShowInQueue,
}: CompletionModalProps) {
  const { t } = useTranslation();
  const confettiOnComplete = useAppSettingsStore((s) => s.settings.confettiOnComplete);
  const confettiRef = useRef<ConfettiFire | null>(null);

  useEffect(() => {
    if (!open || !firstResultPath || !confettiOnComplete) return;
    try {
      // 明确禁用 worker 模式，避免在受限环境/CSP 下静默失败
      const confettiApi = confetti as unknown as {
        (options?: object): Promise<null>;
        create?: (canvas?: HTMLCanvasElement | null, globalOptions?: object) => ConfettiFire;
      };
      const fire =
        confettiRef.current ??
        (confettiApi.create
          ? confettiApi.create(undefined, {
              resize: true,
              useWorker: false,
            })
          : (confettiApi as ConfettiFire));
      confettiRef.current = fire;

      void fire({
        particleCount: 120,
        spread: 78,
        startVelocity: 45,
        origin: { y: 0.62 },
        zIndex: 2000,
        disableForReducedMotion: false,
      });
      window.setTimeout(() => {
        void fire({
          particleCount: 80,
          spread: 90,
          startVelocity: 38,
          origin: { y: 0.58 },
          zIndex: 2000,
          disableForReducedMotion: false,
        });
      }, 180);
      logger.info("completion-modal: confetti fired");
    } catch (e) {
      logger.error("completion-modal: confetti failed", e);
    }
  }, [open, firstResultPath, confettiOnComplete]);

  useEffect(() => {
    return () => {
      try {
        confettiRef.current?.reset?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const handleOpenImage = useCallback(() => {
    if (firstResultPath) invoke("open_path", { path: firstResultPath, kind: "file" });
  }, [firstResultPath]);

  const handleOpenFolder = useCallback(() => {
    if (firstResultPath) {
      const dir = firstResultPath.replace(/[/\\][^/\\]+$/, "") || firstResultPath;
      invoke("open_path", { path: dir, kind: "folder" });
    }
  }, [firstResultPath]);

  const handleCopy = useCallback(() => {
    if (firstResultPath) void copyResultToClipboard(firstResultPath);
  }, [firstResultPath]);

  if (!open) return null;

  const imageSrc = firstResultPath
    ? (() => {
        try {
          return convertFileSrc(firstResultPath);
        } catch {
          return "";
        }
      })()
    : "";

  const single = batchSize <= 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="completion-modal-title"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div
        className="flex max-h-[90vh] max-w-[90vw] flex-col gap-4 rounded-lg border p-4 shadow-xl"
        style={{
          borderColor: "var(--split-color)",
          backgroundColor: "var(--solid-block-color)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="completion-modal-title" className="text-lg font-semibold" style={{ color: "var(--content-color)" }}>
          {t("queue.completionTitle")}
        </h2>
        {imageSrc && (
          <div className="flex justify-center overflow-auto">
            <img
              src={imageSrc}
              alt="结果 GIF"
              className="max-h-[50vh] max-w-full object-contain"
            />
          </div>
        )}
        {!imageSrc && firstResultPath && (
          <p className="text text-sm" style={{ color: "var(--desc-color)" }}>
            {t("queue.resultSaved")}<span className="text">{firstResultPath}</span>
          </p>
        )}
        {!firstResultPath && (
          <p className="desc text-sm">{t("queue.noSuccessInBatch")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {firstResultPath ? (
            single ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenImage}
                  className="primary-color rounded px-3 py-1.5 text-sm"
                >
                  {t("queue.openImage")}
                </button>
                <button
                  type="button"
                  onClick={handleOpenFolder}
                  className="rounded border px-3 py-1.5 text-sm"
                >
                  {t("queue.openFolderBtn")}
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="rounded border px-3 py-1.5 text-sm"
                >
                  {t("queue.copyBtn")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleOpenFolder}
                  className="primary-color rounded px-3 py-1.5 text-sm"
                >
                  {t("queue.openFolderBtn")}
                </button>
                {onShowInQueue && (
                  <button
                    type="button"
                    onClick={onShowInQueue}
                    className="rounded border px-3 py-1.5 text-sm"
                  >
                    {t("queue.showInQueueBtn")}
                  </button>
                )}
              </>
            )
          ) : (
            onShowInQueue && batchSize > 1 && (
              <button
                type="button"
                onClick={onShowInQueue}
                className="rounded border px-3 py-1.5 text-sm"
              >
                {t("queue.showInQueueBtn")}
              </button>
            )
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded border px-3 py-1.5 text-sm"
          >
            {t("queue.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
