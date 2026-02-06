/** 借鉴自 BiliTools：toggle (Switch) — 胶囊形轨道，内层圆点滑动；覆盖全局 button 高度以保持 pill 形状 */

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  "aria-label"?: string;
  className?: string;
}

export default function Toggle({
  checked,
  onChange,
  "aria-label": ariaLabel,
  className = "",
}: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className={`inline-flex h-6 w-10 shrink-0 overflow-hidden rounded-full p-1 ${checked ? "primary-color" : ""} ${className}`}
      style={{ minHeight: 0 }}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      <div
        className="h-full w-4 shrink-0 rounded-full transition-transform duration-200 ease-out"
        style={{
          transform: checked ? "translateX(100%)" : "translateX(0)",
          backgroundColor: checked ? "var(--primary-text)" : "var(--desc-color)",
          minWidth: "1rem",
        }}
      />
    </button>
  );
}
