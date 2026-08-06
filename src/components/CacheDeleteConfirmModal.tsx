/** 缓存删除确认 */
import { useTranslation } from "react-i18next";
import type { CacheDeletePreview } from "../types/bili";

interface Props {
  preview: CacheDeletePreview | null;
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CacheDeleteConfirmModal({
  preview,
  open,
  onConfirm,
  onCancel,
  busy,
}: Props) {
  const { t } = useTranslation();
  if (!open || !preview) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
    >
      <div
        className="max-h-[80vh] w-full max-w-lg overflow-auto rounded-xl border p-4 shadow-lg"
        style={{
          background: "var(--solid-block-color, #fff)",
          borderColor: "var(--split-color)",
          color: "var(--content-color)",
        }}
      >
        <h3 className="text-base font-semibold" style={{ color: "var(--content-color)" }}>
          {t("bili.deleteConfirm")}
        </h3>
        <p className="mt-1 text-sm desc">
          {t("bili.deletePreviewTotal", {
            count: preview.totalCount,
            size: formatBytes(preview.totalBytes),
          })}
        </p>
        <ul className="mt-3 max-h-48 space-y-2 overflow-auto text-xs">
          {preview.items.map((it) => (
            <li key={it.cacheKey} style={{ color: "var(--content-color)" }}>
              <div className="font-medium">{it.title}</div>
              <div className="desc break-all">{it.filePath}</div>
              <div className="desc">{formatBytes(it.fileSize)}</div>
            </li>
          ))}
        </ul>
        {preview.truncated ? (
          <p className="mt-2 text-xs desc">… +{preview.omittedCount}</p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onCancel}
            disabled={busy}
          >
            {t("download.cancel")}
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onConfirm}
            disabled={busy}
          >
            {t("bili.deleteConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
