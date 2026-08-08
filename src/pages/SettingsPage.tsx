/** 设置页：调试、语言、主题、关窗行为、开机自启、毛玻璃效果、日志、可选 ffmpeg/gifski 路径 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { isEnabled as isAutostartEnabled, enable as enableAutostart, disable as disableAutostart } from "@tauri-apps/plugin-autostart";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleQuestion } from "@fortawesome/free-regular-svg-icons";
import { resolveLanguage, useAppSettingsStore, type CloseBehavior } from "../stores";
import Dropdown from "../components/Dropdown";
import Toggle from "../components/Toggle";
import BiliLoginPanel from "../components/BiliLoginPanel";
import CacheLocationSettings from "../components/CacheLocationSettings";
import OutputSettings from "../components/OutputSettings";

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { settings, loaded, loadSettings, updateSettings } = useAppSettingsStore();
  const [autostart, setAutostart] = useState(false);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    isAutostartEnabled().then(setAutostart).catch(() => setAutostart(false));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    i18n.changeLanguage(resolveLanguage(settings.language));
  }, [loaded, settings.language, i18n]);

  const languageOptions = [
    { id: "system", label: t("settings.languageSystem") },
    { id: "zh", label: "中文" },
    { id: "en", label: "English" },
  ];

  const themeOptions = [
    { id: "light", label: t("settings.themeLight") },
    { id: "dark", label: t("settings.themeDark") },
    { id: "system", label: t("settings.themeSystem") },
  ];

  const closeBehaviorOptions = [
    { id: "ask", label: t("settings.closeBehaviorAsk") },
    { id: "minimize", label: t("settings.closeBehaviorMinimize") },
    { id: "quit", label: t("settings.closeBehaviorQuit") },
  ];

  if (!loaded) {
    return (
      <div className="p-4">
        <p className="text-sm desc">{t("settings.hint")}</p>
      </div>
    );
  }

  // 布局对齐 QueuePage：外层限高 overflow-hidden，内层 flex-1 负责滚动
  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden p-4"
      style={{ maxHeight: "680px" }}
    >
      <h2 className="mb-4 shrink-0 text-lg font-semibold" style={{ color: "var(--content-color)" }}>
        {t("settings.title")}
      </h2>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-2 pr-1">
        <BiliLoginPanel />

        <CacheLocationSettings />

        <section
          className="flex flex-col gap-3 rounded-xl border p-4"
          style={{ borderColor: "var(--split-color)" }}
        >
          <OutputSettings
            radioName="settingsDefaultOutputMode"
            titleKey="settings.defaultOutputLocation"
            params={{
              outputMode: settings.defaultOutputMode,
              customOutputDir: settings.defaultCustomOutputDir,
            }}
            onChange={(patch) => {
              void updateSettings({
                ...(patch.outputMode !== undefined
                  ? { defaultOutputMode: patch.outputMode }
                  : {}),
                ...(patch.customOutputDir !== undefined
                  ? { defaultCustomOutputDir: patch.customOutputDir }
                  : {}),
              });
            }}
          />
        </section>

        <section
          className="flex flex-col gap-3 rounded-xl border p-4"
          style={{ borderColor: "var(--split-color)" }}
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <div onClick={(e) => e.stopPropagation()}>
                <Toggle
                  checked={settings.debug}
                  onChange={(v) => updateSettings({ debug: v })}
                  aria-label={t("settings.debug")}
                />
              </div>
              <span className="font-medium" style={{ color: "var(--content-color)" }}>
                {t("settings.debug")}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div onClick={(e) => e.stopPropagation()}>
                <Toggle
                  checked={settings.confettiOnComplete}
                  onChange={(v) => updateSettings({ confettiOnComplete: v })}
                  aria-label={t("settings.confettiOnComplete")}
                />
              </div>
              <span className="font-medium" style={{ color: "var(--content-color)" }}>
                {t("settings.confettiOnComplete")}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div onClick={(e) => e.stopPropagation()}>
                <Toggle
                  checked={autostart}
                  onChange={(v) => {
                    setAutostart(v);
                    (v ? enableAutostart() : disableAutostart())
                      .then(() => isAutostartEnabled().then(setAutostart))
                      .catch(() => setAutostart(!v));
                  }}
                  aria-label={t("settings.autostart")}
                />
              </div>
              <span className="font-medium" style={{ color: "var(--content-color)" }}>
                {t("settings.autostart")}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div onClick={(e) => e.stopPropagation()}>
                <Toggle
                  checked={settings.windowEffectEnabled}
                  onChange={(v) => updateSettings({ windowEffectEnabled: v })}
                  aria-label={t("settings.windowEffectEnabled")}
                />
              </div>
              <span className="font-medium" style={{ color: "var(--content-color)" }}>
                {t("settings.windowEffectEnabled")}
              </span>
              <span
                className="inline-flex cursor-help items-center opacity-45 transition-opacity hover:opacity-80"
                title={t("settings.windowEffectEnabledHint")}
                aria-label={t("settings.windowEffectEnabledHint")}
              >
                <FontAwesomeIcon
                  icon={faCircleQuestion}
                  className="text-xs"
                  style={{ color: "var(--desc-color)" }}
                />
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm desc">{t("settings.language")}</span>
              <Dropdown
                value={settings.language}
                options={languageOptions}
                onChange={(v) => {
                  const lang = v as "system" | "zh" | "en";
                  updateSettings({ language: lang });
                  i18n.changeLanguage(resolveLanguage(lang));
                }}
                className="max-w-40"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-sm desc">{t("settings.theme")}</span>
              <Dropdown
                value={settings.theme}
                options={themeOptions}
                onChange={(v) => updateSettings({ theme: v as "light" | "dark" | "system" })}
                className="max-w-40"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-sm desc">{t("settings.closeBehavior")}</span>
              <Dropdown
                value={settings.closeBehavior}
                options={closeBehaviorOptions}
                onChange={(v) => updateSettings({ closeBehavior: v as CloseBehavior })}
                className="max-w-48"
              />
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium" style={{ color: "var(--content-color)" }}>
            {t("settings.logArea")}
          </h3>
          <button
            type="button"
            className="rounded-lg border px-4 py-2 text-sm font-medium transition-colors"
            style={{
              borderColor: "var(--split-color)",
              color: "var(--content-color)",
            }}
            onClick={() => invoke("open_logs_dir").catch(() => {})}
          >
            {t("settings.openLogsFolder")}
          </button>
        </section>

        <section
          className="flex flex-col gap-3 rounded-xl border p-4"
          style={{ borderColor: "var(--split-color)" }}
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-sm desc">{t("settings.ffmpegPath")}</span>
            <input
              type="text"
              placeholder={t("settings.pathOptional")}
              value={settings.ffmpegPath ?? ""}
              onChange={(e) => updateSettings({ ffmpegPath: e.target.value.trim() || undefined })}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-sm desc">{t("settings.gifskiPath")}</span>
            <input
              type="text"
              placeholder={t("settings.pathOptional")}
              value={settings.gifskiPath ?? ""}
              onChange={(e) => updateSettings({ gifskiPath: e.target.value.trim() || undefined })}
              className="w-full"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
