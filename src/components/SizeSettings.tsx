/** 借鉴自 BiliTools：尺寸预设 + 百分比 + 宽高输入 — 与后端 params.width 对齐 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Dropdown from "./Dropdown";
import Toggle from "./Toggle";
import type { ConversionParams } from "../types";
import {
  SIZE_PRESETS as PRESETS_MAP,
  WIDTH_PRESET_TO_PX as WIDTH_MAP,
  HEIGHT_PRESET_TO_PX as HEIGHT_MAP,
  PERCENT_PRESETS as PERCENT_PRESETS_MAP,
  PERCENT_PRESET_TO_VALUE as PERCENT_MAP,
} from "../constants/sizePresets";

export interface SizeSettingsProps {
  params: Pick<ConversionParams, "sizePreset" | "width" | "height" | "usePercent" | "percent" | "fps">;
  sourceWidth?: number | null;
  sourceHeight?: number | null;
  onChange: (patch: Partial<ConversionParams>) => void;
  /** 渲染在宽高/帧率行最右侧（如最终时长） */
  trailing?: ReactNode;
}

function clampNum(v: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, v)));
}

/** 根据当前百分比数值反推预设 key；不匹配任一预设时返回 "custom" */
function percentToPresetKey(percent: number | null): string {
  if (percent == null) return "custom";
  for (const [key, val] of Object.entries(PERCENT_MAP)) {
    if (val === percent) return key;
  }
  return "custom";
}

export default function SizeSettings({
  params,
  sourceWidth,
  sourceHeight,
  onChange,
  trailing,
}: SizeSettingsProps) {
  const { t } = useTranslation();
  const [widthInput, setWidthInput] = useState(
    params.width != null ? String(params.width) : ""
  );
  const [heightInput, setHeightInput] = useState(
    params.height != null ? String(params.height) : ""
  );
  const [percentInput, setPercentInput] = useState(
    params.percent != null ? String(params.percent) : ""
  );
  const syncFromParams = useCallback(() => {
    setWidthInput(params.width != null ? String(params.width) : "");
    setHeightInput(params.height != null ? String(params.height) : "");
    setPercentInput(params.percent != null ? String(params.percent) : "");
  }, [params.width, params.height, params.percent]);

  useEffect(() => {
    syncFromParams();
  }, [params.sizePreset, params.width, params.height, params.percent, params.usePercent, syncFromParams]);

  const applyPreset = useCallback(
    (preset: string) => {
      if (params.usePercent) {
        if (preset === "custom") {
          onChange({ sizePreset: "custom" });
          return;
        }
        const pct = PERCENT_MAP[preset];
        if (pct != null) {
          setPercentInput(String(pct));
          if (sourceWidth != null && sourceHeight != null) {
            const w = Math.round((sourceWidth * pct) / 100);
            const h = Math.round((sourceHeight * pct) / 100);
            onChange({ sizePreset: preset, usePercent: true, percent: pct, width: w, height: h });
            setWidthInput(String(w));
            setHeightInput(String(h));
          } else {
            onChange({ sizePreset: preset, usePercent: true, percent: pct });
          }
        }
        return;
      }
      const w = WIDTH_MAP[preset];
      const h = HEIGHT_MAP[preset];
      if (w != null) {
        onChange({ sizePreset: preset, width: w, height: null, usePercent: false, percent: null });
        setWidthInput(String(w));
        setHeightInput("");
      } else if (h != null) {
        const derivedW = sourceWidth != null && sourceHeight != null && sourceHeight > 0
          ? Math.round((sourceWidth / sourceHeight) * h)
          : Math.round((h * 16) / 9);
        onChange({ sizePreset: preset, width: derivedW, height: h, usePercent: false, percent: null });
        setWidthInput(String(derivedW));
        setHeightInput(String(h));
      } else if (preset === "original" && sourceWidth != null && sourceHeight != null) {
        onChange({ sizePreset: preset, width: sourceWidth, height: sourceHeight, usePercent: false, percent: null });
        setWidthInput(String(sourceWidth));
        setHeightInput(String(sourceHeight));
      } else if (preset === "custom") {
        onChange({ sizePreset: preset });
      }
    },
    [onChange, params.usePercent, sourceWidth, sourceHeight]
  );

  const onWidthBlur = useCallback(() => {
    const n = parseInt(widthInput, 10);
    if (!Number.isNaN(n) && n > 0) {
      const w = clampNum(n, 1, 4096);
      setWidthInput(String(w));
      if (params.height == null) {
        const h = Math.round((w * 9) / 16);
        onChange({ width: w, height: h });
        setHeightInput(String(h));
      } else {
        onChange({ width: w });
      }
    }
  }, [widthInput, params.height, onChange]);

  const onHeightBlur = useCallback(() => {
    const n = parseInt(heightInput, 10);
    if (!Number.isNaN(n) && n > 0) {
      const h = clampNum(n, 1, 4096);
      setHeightInput(String(h));
      if (params.width == null) {
        const w = Math.round((h * 16) / 9);
        onChange({ width: w, height: h });
        setWidthInput(String(w));
      } else {
        onChange({ height: h });
      }
    }
  }, [heightInput, params.width, onChange]);

  const presetOptions = params.usePercent
    ? [
        ...Object.entries(PERCENT_PRESETS_MAP).map(([key, label]) => ({ id: key, label })),
        { id: "custom" as const, label: t("convert.sizePreset.custom") },
      ]
    : Object.keys(PRESETS_MAP).map((key) => ({ id: key, label: t(`convert.sizePreset.${key}`) }));

  const presetValue = params.usePercent ? percentToPresetKey(params.percent) : params.sizePreset;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>{t("convert.preset")}</span>
          <Dropdown
            value={presetValue}
            options={presetOptions}
            onChange={(k) => applyPreset(k)}
            className="max-w-48 shrink-0"
          />
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm">
          <Toggle
            checked={params.usePercent}
            onChange={(v) => {
              if (v) {
                const pct = params.percent ?? 100;
                if (sourceWidth != null && sourceHeight != null) {
                  const w = Math.round((sourceWidth * pct) / 100);
                  const h = Math.round((sourceHeight * pct) / 100);
                  onChange({ usePercent: true, sizePreset: percentToPresetKey(pct), percent: pct, width: w, height: h });
                  setWidthInput(String(w));
                  setHeightInput(String(h));
                } else {
                  onChange({ usePercent: true, sizePreset: percentToPresetKey(pct), percent: pct });
                }
                setPercentInput(String(pct));
              } else {
                onChange({ usePercent: false, percent: null, sizePreset: "custom" });
                setPercentInput("");
              }
            }}
            aria-label={t("convert.percentBased")}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.percentBased")}</span>
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={100}
            disabled={!params.usePercent}
            value={params.usePercent ? percentInput : ""}
            onChange={(e) => params.usePercent && setPercentInput(e.target.value)}
            onBlur={() => {
              if (!params.usePercent) return;
              const n = parseInt(percentInput, 10);
              if (!Number.isNaN(n) && n >= 1 && n <= 100) {
                const pct = n;
                setPercentInput(String(pct));
                if (sourceWidth != null && sourceHeight != null) {
                  const w = Math.round((sourceWidth * pct) / 100);
                  const h = Math.round((sourceHeight * pct) / 100);
                  onChange({ sizePreset: percentToPresetKey(pct), usePercent: true, percent: pct, width: w, height: h });
                  setWidthInput(String(w));
                  setHeightInput(String(h));
                } else {
                  onChange({ sizePreset: percentToPresetKey(pct), usePercent: true, percent: pct });
                }
              } else {
                setPercentInput(params.percent != null ? String(params.percent) : "");
              }
            }}
            className="max-w-16"
            style={params.usePercent ? undefined : { opacity: 0.6, cursor: "not-allowed" }}
          />
          <span className="text-sm" style={{ color: "var(--content-color)" }}>%</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>{t("convert.width")}</span>
          <input
            type="number"
            value={widthInput}
            onChange={(e) => {
              setWidthInput(e.target.value);
              const n = parseInt(e.target.value, 10);
              if (!Number.isNaN(n) && n > 0 && !params.usePercent) onChange({ width: n, height: params.height ?? undefined });
            }}
            onBlur={onWidthBlur}
            className="max-w-28"
          />
        </div>
        <span className="text-sm" style={{ color: "var(--content-color)" }}>×</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>{t("convert.height")}</span>
          <input
            type="number"
            value={heightInput}
            onChange={(e) => {
              setHeightInput(e.target.value);
              const n = parseInt(e.target.value, 10);
              if (!Number.isNaN(n) && n > 0 && !params.usePercent) onChange({ height: n, width: params.width ?? undefined });
            }}
            onBlur={onHeightBlur}
            className="max-w-28"
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-sm" style={{ color: "var(--content-color)" }}>{t("convert.fps")}</span>
          <input
            type="number"
            min={1}
            max={60}
            value={String(params.fps)}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (!Number.isNaN(n) && n >= 1 && n <= 60) onChange({ fps: n });
            }}
            className="max-w-24"
          />
        </div>
        {trailing != null && <div className="ml-auto shrink-0">{trailing}</div>}
      </div>
    </div>
  );
}
