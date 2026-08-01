/** 渲染设置（quality、loop）+「应用 □时间出入点 □尺寸 到全部视频」 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Toggle from "./Toggle";
import type { ConversionParams } from "../types";

export interface RenderSettingsProps {
  params: Pick<ConversionParams, "encoder" | "quality" | "loop">;
  onChange: (patch: Partial<ConversionParams>) => void;
  applyTimeToAll?: boolean;
  onApplyTimeToAllChange?: (v: boolean) => void;
  applySizeToAll?: boolean;
  onApplySizeToAllChange?: (v: boolean) => void;
  /** 渲染在「质量 循环」同一行最右侧 */
  trailing?: ReactNode;
}

function ApplyCheck({
  checked,
  onChange,
  label,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  ariaLabel: string;
}) {
  return (
    <label
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 text-sm ${checked ? "apply-to-all-toggle-label" : ""}`}
      style={{ color: "var(--content-color)" }}
    >
      <input
        type="checkbox"
        checked={checked}
        aria-label={ariaLabel}
        className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded-sm"
        style={{ accentColor: "var(--primary-color)" }}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export default function RenderSettings({
  params,
  onChange,
  applyTimeToAll = false,
  onApplyTimeToAllChange,
  applySizeToAll = false,
  onApplySizeToAllChange,
  trailing,
}: RenderSettingsProps) {
  const { t } = useTranslation();
  const showApply =
    onApplyTimeToAllChange != null && onApplySizeToAllChange != null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>
            {t("convert.quality")}
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={20}
            value={params.quality}
            onChange={(e) => onChange({ quality: parseInt(e.target.value, 10) })}
            className="w-24"
          />
          <span className="text-sm tabular-nums" style={{ color: "var(--content-color)" }}>
            {params.quality}%
          </span>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm">
          <Toggle
            checked={params.loop}
            onChange={(v) => onChange({ loop: v })}
            aria-label={t("convert.loop")}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.loop")}</span>
        </label>
        {showApply && (
          <span
            className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm"
            style={{ color: "var(--content-color)" }}
          >
            <span>{t("convert.applyToAllPrefix")}</span>
            <ApplyCheck
              checked={applyTimeToAll}
              onChange={onApplyTimeToAllChange}
              label={t("convert.applyTimeLabel")}
              ariaLabel={t("convert.applyTimeToAllVideos")}
            />
            <ApplyCheck
              checked={applySizeToAll}
              onChange={onApplySizeToAllChange}
              label={t("convert.applySizeLabel")}
              ariaLabel={t("convert.applySizeToAllVideos")}
            />
            <span>{t("convert.applyToAllSuffix")}</span>
          </span>
        )}
        {trailing != null && <div className="ml-auto shrink-0">{trailing}</div>}
      </div>
    </div>
  );
}
