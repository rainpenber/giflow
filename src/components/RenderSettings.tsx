/** 借鉴自 BiliTools：渲染设置（quality、loop）+ 可选右侧 trailing（如最终GIF时长）— 与后端 params 对齐 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Toggle from "./Toggle";
import type { ConversionParams } from "../types";

export interface RenderSettingsProps {
  params: Pick<ConversionParams, "encoder" | "quality" | "loop">;
  onChange: (patch: Partial<ConversionParams>) => void;
  /** 应用到所有视频（玫红色高亮），默认 false */
  applyToAll?: boolean;
  onApplyToAllChange?: (v: boolean) => void;
  /** 渲染在「质量 循环」同一行最右侧 */
  trailing?: ReactNode;
}

export default function RenderSettings({
  params,
  onChange,
  applyToAll = false,
  onApplyToAllChange,
  trailing,
}: RenderSettingsProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>{t("convert.quality")}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={20}
            value={params.quality}
            onChange={(e) => onChange({ quality: parseInt(e.target.value, 10) })}
            className="w-24"
          />
          <span className="text-sm tabular-nums" style={{ color: "var(--content-color)" }}>{params.quality}%</span>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm">
          <Toggle
            checked={params.loop}
            onChange={(v) => onChange({ loop: v })}
            aria-label={t("convert.loop")}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.loop")}</span>
        </label>
        {onApplyToAllChange != null && (
          <label className="flex shrink-0 items-center gap-2 text-sm">
            <Toggle
              checked={applyToAll}
              onChange={onApplyToAllChange}
              aria-label={t("convert.applyToAllVideos")}
              className={applyToAll ? "apply-to-all-toggle" : ""}
            />
            <span className={applyToAll ? "apply-to-all-toggle-label" : ""} style={{ color: "var(--content-color)" }}>
              {t("convert.applyToAllVideos")}
            </span>
          </label>
        )}
        {trailing != null && <div className="ml-auto shrink-0">{trailing}</div>}
      </div>
    </div>
  );
}
