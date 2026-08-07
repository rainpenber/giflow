/** 切换缓存根时的旧缓存处理策略 */
import { useTranslation } from "react-i18next";

export type RelocatePolicy = "migrate" | "keep" | "abandonPointers";

interface Props {
  open: boolean;
  busy?: boolean;
  onPick: (policy: RelocatePolicy) => void;
  onCancel: () => void;
}

export default function CacheRelocateModal({ open, busy, onPick, onCancel }: Props) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
    >
      <div
        className="w-full max-w-md rounded-xl border p-4 shadow-lg"
        style={{
          background: "var(--solid-block-color, #fff)",
          borderColor: "var(--split-color)",
        }}
      >
        <h3 className="text-base font-semibold" style={{ color: "var(--content-color)" }}>
          {t("bili.relocateTitle")}
        </h3>
        <div className="mt-4 flex flex-col gap-2">
          {(
            [
              ["migrate", "bili.relocateMigrate"],
              ["keep", "bili.relocateKeep"],
              ["abandonPointers", "bili.relocateAbandon"],
            ] as const
          ).map(([policy, key]) => (
            <button
              key={policy}
              type="button"
              disabled={busy}
              className="rounded-lg border px-3 py-2 text-left text-sm"
              style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
              onClick={() => onPick(policy)}
            >
              {t(key)}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={busy}
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--split-color)", color: "var(--content-color)" }}
            onClick={onCancel}
          >
            {t("download.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
