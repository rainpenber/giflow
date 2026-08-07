/** 借鉴自 BiliTools：自定义标题栏 — 拖拽区 + 最小化/最大化/关闭，无系统装饰 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faWindowMinimize, faWindowRestore, faXmark } from "@fortawesome/free-solid-svg-icons";
import { faSquare } from "@fortawesome/free-regular-svg-icons";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { triggerWindowClose } from "../hooks/useCloseFlow";

const TITLE_BAR_HEIGHT = 30;

export default function TitleBar() {
  const { t } = useTranslation();
  const [isMaximized, setIsMaximized] = useState(false);
  const appWindow = getCurrentWindow();

  useEffect(() => {
    const unlisten = appWindow.onResized(async () => {
      setIsMaximized(await appWindow.isMaximized());
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [appWindow]);

  return (
    <div
      className="titlebar flex w-full shrink-0 items-stretch bg-transparent"
      style={{ height: TITLE_BAR_HEIGHT }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest(".titlebar-buttons")) return;
        appWindow.toggleMaximize();
      }}
    >
      {/* 仅左侧区域可拖拽，右侧按钮区不参与拖拽，确保按钮可点击 */}
      <div data-tauri-drag-region className="min-w-0 flex-1" />
      <div className="titlebar-buttons flex shrink-0 items-center">
        <button
          type="button"
          className="titlebar-btn inline-flex h-[29px] w-[45px] cursor-pointer items-center justify-center text-xs transition-colors hover:bg-[var(--block-color)]"
          style={{ color: "var(--content-color)" }}
          onClick={() => appWindow.minimize()}
          aria-label={t("window.minimize")}
        >
          <FontAwesomeIcon icon={faWindowMinimize} style={{ fontSize: "0.65rem" }} />
        </button>
        <button
          type="button"
          className="titlebar-btn inline-flex h-[29px] w-[45px] cursor-pointer items-center justify-center text-xs transition-colors hover:bg-[var(--block-color)]"
          style={{ color: "var(--content-color)" }}
          onClick={() => appWindow.toggleMaximize()}
          aria-label={isMaximized ? t("window.restore") : t("window.maximize")}
        >
          <FontAwesomeIcon icon={isMaximized ? faWindowRestore : faSquare} style={{ fontSize: "0.65rem" }} />
        </button>
        <button
          type="button"
          className="titlebar-btn titlebar-btn-close inline-flex h-[29px] w-[45px] cursor-pointer items-center justify-center text-xs transition-colors hover:bg-[#c42b1c]"
          style={{ color: "var(--content-color)" }}
          onClick={() => {
            void triggerWindowClose();
          }}
          aria-label={t("window.close")}
        >
          <FontAwesomeIcon icon={faXmark} style={{ fontSize: "0.75rem" }} />
        </button>
      </div>
    </div>
  );
}
