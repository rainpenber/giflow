/** 借鉴自 BiliTools：dropdown — trigger + list，click-outside 关闭 */
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState } from "react";

export interface DropdownOption<T = string> {
  id: T;
  label: string;
}

export interface DropdownProps<T = string> {
  value: T;
  options: DropdownOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}

export default function Dropdown<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLabel = options.find((o) => o.id === value)?.label ?? String(value);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  return (
    <div ref={containerRef} className={`relative inline-block min-w-40 ${className}`}>
      <button
        type="button"
        className="flex w-full items-center gap-1"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span className="min-w-0 flex-1 truncate text-left">{currentLabel}</span>
        <FontAwesomeIcon
          icon={faCaretDown}
          className="text-[10px] transition-transform"
          style={{ transform: open ? "rotate(180deg)" : undefined }}
        />
      </button>
      {open && (
        <div
          className="absolute bottom-full left-0 z-[100] mb-1 flex max-h-64 min-w-40 flex-col overflow-auto rounded-lg border shadow-lg"
          style={{
            backgroundColor: "var(--solid-block-color)",
            borderColor: "var(--split-color)",
          }}
          role="listbox"
        >
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="h-[27px] rounded-none text-left px-2"
              style={{ color: "var(--content-color)" }}
              onClick={() => {
                onChange(opt.id);
                setOpen(false);
              }}
              role="option"
              aria-selected={value === opt.id}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
