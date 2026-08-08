/** 输出位置：所在文件夹 / 系统下载文件夹 / 指定文件夹 */
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import PathSelectRow from "./PathSelectRow";
import type { ConversionParams } from "../types";

export interface OutputSettingsProps {
  params: Pick<ConversionParams, "outputMode" | "customOutputDir">;
  onChange: (patch: Partial<ConversionParams>) => void;
  /** 页面内多处复用时区分 radio group */
  radioName?: string;
  /** 覆盖标题；默认 convert.outputLocation */
  titleKey?: string;
}

export default function OutputSettings({
  params,
  onChange,
  radioName = "outputMode",
  titleKey = "convert.outputLocation",
}: OutputSettingsProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (params.outputMode !== "downloadsDir") return;
    if (params.customOutputDir) return;
    void invoke<{ path: string | null }>("get_downloads_dir")
      .then((r) => {
        if (r.path) onChange({ outputMode: "downloadsDir", customOutputDir: r.path });
      })
      .catch(() => {});
  }, [params.outputMode, params.customOutputDir, onChange]);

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

  const selectDownloads = useCallback(() => {
    void invoke<{ path: string | null }>("get_downloads_dir")
      .then((r) => {
        onChange({
          outputMode: "downloadsDir",
          customOutputDir: r.path,
        });
      })
      .catch(() => onChange({ outputMode: "downloadsDir" }));
  }, [onChange]);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
        {t(titleKey)}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex shrink-0 items-center gap-1.5 text-sm">
          <input
            type="radio"
            name={radioName}
            checked={params.outputMode === "downloadsDir"}
            onChange={selectDownloads}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.downloadsDir")}</span>
        </label>
        <label className="flex shrink-0 items-center gap-1.5 text-sm">
          <input
            type="radio"
            name={radioName}
            checked={params.outputMode === "sourceDir"}
            onChange={() => onChange({ outputMode: "sourceDir", customOutputDir: null })}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.sourceDir")}</span>
        </label>
        <label className="flex shrink-0 items-center gap-1.5 text-sm">
          <input
            type="radio"
            name={radioName}
            checked={params.outputMode === "customDir"}
            onChange={() => onChange({ outputMode: "customDir" })}
          />
          <span style={{ color: "var(--content-color)" }}>{t("convert.customDir")}</span>
        </label>
        <PathSelectRow
          path={
            params.outputMode === "downloadsDir"
              ? (params.customOutputDir ?? "")
              : params.outputMode === "customDir"
                ? (params.customOutputDir ?? "")
                : ""
          }
          placeholder={
            params.outputMode === "downloadsDir"
              ? t("convert.downloadsDir")
              : t("convert.notSelected")
          }
          onSelect={pickDir}
          disabled={params.outputMode !== "customDir"}
          className="min-w-0 flex-1"
        />
      </div>
    </div>
  );
}
