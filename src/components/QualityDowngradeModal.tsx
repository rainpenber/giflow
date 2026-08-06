/** 无权画质降级弹窗 */
import { useTranslation } from "react-i18next";

interface Props {
  open: boolean;
  taskId: string | null;
  detail?: string | null;
  onAccept: (taskId: string) => void;
  onCancel: () => void;
}

export default function QualityDowngradeModal({
  open,
  taskId,
  detail,
  onAccept,
  onCancel,
}: Props) {
  const { t } = useTranslation();
  if (!open || !taskId) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
    >
      <div
        className="w-full max-w-md rounded-xl border p-4"
        style={{ background: "var(--solid-block-color, #fff)", borderColor: "var(--split-color)" }}
      >
        <h3 className="font-semibold" style={{ color: "var(--content-color)" }}>
          {t("download.qualityDeniedTitle")}
        </h3>
        <p className="mt-2 text-sm desc">{t("download.qualityDeniedBody")}</p>
        {detail ? (
          <p
            className="mt-2 max-h-28 overflow-auto break-words rounded border p-2 text-xs"
            style={{
              borderColor: "var(--split-color)",
              color: "var(--content-color)",
              background: "var(--button-color)",
            }}
          >
            {detail}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onCancel}
          >
            {t("download.cancel")}
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => onAccept(taskId)}
          >
            {t("download.qualityDowngrade")}
          </button>
        </div>
      </div>
    </div>
  );
}
