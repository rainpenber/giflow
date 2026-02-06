/** 借鉴自 BiliTools .io：输出位置 — 所在文件夹 / 指定文件夹 + PathSelectRow */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import PathSelectRow from "./PathSelectRow";
import type { ConversionParams } from "../types";

export interface OutputSettingsProps {
  params: Pick<ConversionParams, "outputMode" | "customOutputDir">;
  onChange: (patch: Partial<ConversionParams>) => void;
}

export default function OutputSettings({ params, onChange }: OutputSettingsProps) {
  const { t } = useTranslation();
  const pickDir = useCallback(async () => {
    try {
      const result = await invoke<{ path: string | null }>("select_output_dir", {});
      if (result.path != null) {
        onChange({ outputMode: "customDir", customOutputDir: result.path });
      }
    } catch {
      // 忽略
    }
  }, [onChange]);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium" style={{ color: "var(--content-color)" }}>{t("convert.outputLocation")}</span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex shrink-0 items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="outputMode"
            checked={params.outputMode === "sourceDir"}
            onChange={() => onChange({ outputMode: "sourceDir", customOutputDir: null })}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.sourceDir")}</span>
        </label>
        <label className="flex shrink-0 items-center gap-1.5 text-sm">
          <input
            type="radio"
            name="outputMode"
            checked={params.outputMode === "customDir"}
            onChange={() => onChange({ outputMode: "customDir" })}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.customDir")}</span>
        </label>
        <PathSelectRow
          path={params.customOutputDir ?? ""}
          placeholder={t("convert.notSelected")}
          onSelect={pickDir}
          disabled={params.outputMode !== "customDir"}
          className="min-w-0 flex-1"
        />
      </div>
    </div>
  );
}
