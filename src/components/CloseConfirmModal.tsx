/** 关窗确认：最小化到托盘 / 退出程序，可选记住选择 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

export type CloseAction = "minimize" | "quit";

interface Props {
  open: boolean;
  onConfirm: (action: CloseAction, remember: boolean) => void;
  onCancel: () => void;
}

export default function CloseConfirmModal({ open, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();
  const [action, setAction] = useState<CloseAction>("minimize");
  const [remember, setRemember] = useState(false);

  // 每次重新打开时重置选项，避免上次勾选状态残留
  useEffect(() => {
    if (open) {
      setAction("minimize");
      setRemember(false);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
    >
      <div
        className="w-full max-w-sm rounded-xl border p-4"
        style={{ background: "var(--solid-block-color, #fff)", borderColor: "var(--split-color)" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-confirm-title"
      >
        <h3
          id="close-confirm-title"
          className="font-semibold"
          style={{ color: "var(--content-color)" }}
        >
          {t("closeConfirm.title")}
        </h3>
        <p className="mt-2 text-sm desc">{t("closeConfirm.body")}</p>

        <div className="mt-4 flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm" style={{ color: "var(--content-color)" }}>
            <input
              type="radio"
              name="close-action"
              checked={action === "minimize"}
              onChange={() => setAction("minimize")}
            />
            {t("closeConfirm.minimize")}
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm" style={{ color: "var(--content-color)" }}>
            <input
              type="radio"
              name="close-action"
              checked={action === "quit"}
              onChange={() => setAction("quit")}
            />
            {t("closeConfirm.quit")}
          </label>
          <label className="mt-1 flex cursor-pointer items-center gap-2 text-sm desc">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            {t("closeConfirm.remember")}
          </label>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onCancel}
          >
            {t("closeConfirm.cancel")}
          </button>
          <button
            type="button"
            className="rounded-lg border px-3 py-1.5 text-sm font-medium"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={() => onConfirm(action, remember)}
          >
            {t("closeConfirm.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
