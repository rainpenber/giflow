/** 借鉴自 BiliTools .io：路径展示按钮 + 主色文件夹按钮 */
import { useTranslation } from "react-i18next";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFolderOpen } from "@fortawesome/free-regular-svg-icons";

export interface PathSelectRowProps {
  path: string;
  placeholder?: string;
  onSelect: () => void;
  disabled?: boolean;
  className?: string;
}

export default function PathSelectRow({
  path,
  placeholder,
  onSelect,
  disabled = false,
  className = "",
}: PathSelectRowProps) {
  const { t } = useTranslation();
  const display = path.trim() || (placeholder ?? t("convert.notSelected"));
  return (
    <div className={`flex ${disabled ? "pointer-events-none opacity-60" : ""} ${className}`}>
      <button
        type="button"
        className="text min-w-[14rem] max-w-[18rem] truncate rounded-r-none text-left"
        style={{ color: "var(--content-color)", backgroundColor: "var(--button-color)" }}
        onClick={disabled ? undefined : onSelect}
        aria-disabled={disabled}
      >
        {display}
      </button>
      <button
        type="button"
        className="primary-color rounded-l-none px-2"
        onClick={disabled ? undefined : onSelect}
        aria-label={t("convert.select")}
        aria-disabled={disabled}
      >
        <FontAwesomeIcon icon={faFolderOpen} />
      </button>
    </div>
  );
}
