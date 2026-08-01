/** 拆分转换按钮：主文案「转换到GIF/WEBP」+ 右侧三角切换格式；高度对齐全局 button(2rem) */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import type { OutputFormat } from "../types";

export interface SplitConvertButtonProps {
  outputFormat: OutputFormat;
  onStart: () => void;
  onFormatChange: (format: OutputFormat) => void;
  disabled?: boolean;
}

export default function SplitConvertButton({
  outputFormat,
  onStart,
  onFormatChange,
  disabled = false,
}: SplitConvertButtonProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  const primaryLabel =
    outputFormat === "webp" ? t("convert.convertToWebp") : t("convert.convertToGif");
  const altFormat: OutputFormat = outputFormat === "gif" ? "webp" : "gif";
  const altLabel =
    altFormat === "webp" ? t("convert.convertToWebp") : t("convert.convertToGif");

  return (
    <div
      ref={rootRef}
      className="relative flex shrink-0 items-stretch self-end"
      style={{ height: "2rem" }}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={onStart}
        className="primary-color rounded-l-lg rounded-r-none px-3 text-sm font-medium disabled:opacity-50"
        style={{ height: "2rem", minHeight: 0, paddingTop: 0, paddingBottom: 0 }}
      >
        {primaryLabel}
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-label={t("convert.formatMenu")}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="primary-color flex w-7 items-center justify-center rounded-l-none rounded-r-lg border-l border-white/30 text-sm disabled:opacity-50"
        style={{
          height: "2rem",
          minHeight: 0,
          paddingLeft: 0,
          paddingRight: 0,
          paddingTop: 0,
          paddingBottom: 0,
        }}
      >
        <FontAwesomeIcon icon={faCaretDown} className="text-[10px]" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute bottom-full right-0 z-100 mb-1 min-w-36 overflow-hidden rounded-lg border shadow-lg"
          style={{
            backgroundColor: "var(--solid-block-color)",
            borderColor: "var(--split-color)",
          }}
        >
          <button
            type="button"
            role="menuitem"
            className="w-full px-3 text-left text-sm hover:opacity-90"
            style={{
              color: "var(--content-color)",
              height: "2rem",
              minHeight: 0,
              backgroundColor: "transparent",
            }}
            onClick={() => {
              onFormatChange(altFormat);
              setOpen(false);
            }}
          >
            {altLabel}
          </button>
        </div>
      )}
    </div>
  );
}
