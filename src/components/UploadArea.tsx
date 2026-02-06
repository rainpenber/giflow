/** 借鉴自 BiliTools：上传/备选区 — wrapper + 标题行 + 空状态/拖拽区（铺满整块） */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCloudArrowUp, faFilm } from "@fortawesome/free-solid-svg-icons";
import { faFolderOpen } from "@fortawesome/free-regular-svg-icons";
import { useAddVideos } from "../hooks/useAddVideos";

export default function UploadArea() {
  const { t } = useTranslation();
  const { addPaths, pickAndAdd, importDialog, videos } = useAddVideos();

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const files = e.dataTransfer.files;
      const pathsFromDom = files?.length
        ? Array.from(files)
            .map((f) => (f as File & { path?: string }).path)
            .filter((p): p is string => !!p)
        : [];
      if (pathsFromDom.length > 0) {
        void addPaths(pathsFromDom);
      }
    },
    [addPaths]
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const count = videos.length;

  return (
    <>
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <div className="mb-2 flex shrink-0 items-center gap-2">
          <FontAwesomeIcon icon={faFilm} style={{ color: "var(--content-color)" }} />
          <span className="text-sm font-medium" style={{ color: "var(--content-color)" }}>{t("convert.pendingCount", { count })}</span>
        </div>
        <div
          role="button"
          tabIndex={0}
          onClick={pickAndAdd}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onKeyDown={(e) => e.key === "Enter" && pickAndAdd()}
          className="flex h-full min-h-0 w-full flex-1 cursor-pointer flex-col items-center justify-center gap-6 rounded-xl border-2 border-dashed p-8 transition-colors hover:border-[var(--primary-color)] hover:bg-[var(--button-color)]"
          style={{
            borderColor: "var(--split-color)",
            backgroundColor: "var(--block-color)",
          }}
        >
          <FontAwesomeIcon
            icon={faCloudArrowUp}
            className="text-5xl opacity-80"
            style={{ color: "var(--desc-color)" }}
          />
          <p className="text-center text-base" style={{ color: "var(--desc-color)" }}>
            {t("convert.dragHint")}
          </p>
          <button
            type="button"
            className="primary-color flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium shadow-sm"
            onClick={(e) => {
              e.stopPropagation();
              pickAndAdd();
            }}
          >
            <FontAwesomeIcon icon={faFolderOpen} />
            <span>{t("convert.selectFile")}</span>
          </button>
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
  );
}
