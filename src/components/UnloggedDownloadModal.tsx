/** 未登录下载警告 */
import { useTranslation } from "react-i18next";

interface Props {
  open: boolean;
  taskId: string | null;
  onClose: () => void;
  onGoLogin: () => void;
  onContinueGuest: (taskId: string) => void;
}

export default function UnloggedDownloadModal({
  open,
  taskId,
  onClose,
  onGoLogin,
  onContinueGuest,
}: Props) {
  const { t } = useTranslation();
  if (!open || !taskId) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
    >
      <div
        className="w-full max-w-sm rounded-xl border p-4"
        style={{ background: "var(--solid-block-color, #fff)", borderColor: "var(--split-color)" }}
      >
        <h3 className="font-semibold" style={{ color: "var(--content-color)" }}>
          {t("download.unloggedTitle")}
        </h3>
        <p className="mt-2 text-sm desc">{t("download.unloggedBody")}</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onClose}
          >
            {t("download.cancel")}
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => onContinueGuest(taskId)}
          >
            {t("download.continueGuest")}
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onGoLogin}
          >
            {t("download.goLogin")}
          </button>
        </div>
      </div>
    </div>
  );
}
