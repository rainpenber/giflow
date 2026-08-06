/** 借鉴自 BiliTools：左侧边栏导航 — 转换 / 下载 / 任务队列 / 设置 + 底部夜间模式切换 */
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faFilm, faGear, faList, faMoon, faSun } from "@fortawesome/free-solid-svg-icons";
import { useTranslation } from "react-i18next";
import { useCurrentPageStore, useAppSettingsStore, type PageId } from "../stores";

const TAB_IDS: PageId[] = ["convert", "download", "queue", "settings"];

const TAB_ICONS: Record<PageId, typeof faFilm | typeof faDownload | typeof faList | typeof faGear> = {
  convert: faFilm,
  download: faDownload,
  queue: faList,
  settings: faGear,
};

export default function Sidebar() {
  const { t } = useTranslation();
  const { page, setPage } = useCurrentPageStore();
  const { settings, updateSettings } = useAppSettingsStore();
  const isDark =
    settings.theme === "dark" ||
    (settings.theme === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);

  const toggleTheme = () => {
    updateSettings({ theme: isDark ? "light" : "dark" });
  };

  return (
    <aside
      className="flex shrink-0 flex-col gap-3 py-4 px-2.5"
      style={{
        height: "calc(100vh - 30px)",
        backgroundColor: "var(--block-color)",
        borderRight: "1px solid var(--split-color)",
        borderTopLeftRadius: "0.75rem",
      }}
    >
      <nav className="flex flex-1 flex-col gap-3">
        {TAB_IDS.map((id) => {
          const isActive = page === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setPage(id)}
              className="flex h-9 w-9 flex-col items-center justify-center rounded-lg text-xl transition-colors hover:opacity-80"
              style={{
                color: isActive ? "var(--primary-color)" : "var(--desc-color)",
              }}
              title={t(`nav.${id}`)}
              aria-label={t(`nav.${id}`)}
            >
              <FontAwesomeIcon icon={TAB_ICONS[id]} />
            </button>
          );
        })}
      </nav>
      <div className="shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:opacity-80"
          style={{ color: "var(--desc-color)" }}
          title={isDark ? t("settings.themeLight") : t("settings.themeDark")}
          aria-label={isDark ? t("settings.themeLight") : t("settings.themeDark")}
        >
          <FontAwesomeIcon icon={isDark ? faSun : faMoon} />
        </button>
      </div>
    </aside>
  );
}
