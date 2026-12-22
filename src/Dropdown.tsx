import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

type Choice<T> = { value: T; label: string; icon?: ReactNode };

export function Dropdown<T extends string | number | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const open = active !== null;
  const selected = options.findIndex((o) => o.value === value);
  const current = options[selected];

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = button.current!;
    const panel = menu.current!;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const width = Math.max(rect.width, 172);
      const below = window.innerHeight - rect.bottom;
      const above = below < panel.scrollHeight + 18 && rect.top > below;
      panel.style.width = width + "px";
      panel.style.left = Math.min(rect.left, window.innerWidth - width - 10) + "px";
      panel.style.top = above ? "auto" : rect.bottom + 6 + "px";
      panel.style.bottom = above ? window.innerHeight - rect.top + 6 + "px" : "auto";
      panel.style.maxHeight = Math.min(290, (above ? rect.top : below) - 16) + "px";
    }
    function dismiss(e: Event) {
      const target = e.target as Node;
      if (!anchor.contains(target) && !panel.contains(target)) setActive(null);
    }
    position();
    const dialog = anchor.closest("dialog");
    dialog?.addEventListener("scroll", position);
    window.addEventListener("resize", position);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      dialog?.removeEventListener("scroll", position);
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (active !== null) menu.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(index: number) {
    onChange(options[index].value);
    setActive(null);
    button.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        type="button"
        ref={button}
        className="selectButton"
        aria-label={label}
        title={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        role="combobox"
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + "-" + active : undefined}
        onClick={(e) => {
          e.currentTarget.focus({ preventScroll: true });
          setActive(open ? null : Math.max(0, selected));
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            setActive(null);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive(
              active === null
                ? Math.max(0, selected)
                : (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length,
            );
          } else if (open && (e.key === "Home" || e.key === "End")) {
            e.preventDefault();
            setActive(e.key === "Home" ? 0 : options.length - 1);
          } else if (open && (e.key === "Escape" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") setActive(null);
            else choose(active);
          }
        }}
      >
        {current?.icon}
        <span className="grow truncate">{current?.label}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div ref={menu} id={id} className="selectMenu" role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <div
              key={String(option.value)}
              id={id + "-" + index}
              role="option"
              aria-selected={index === selected}
              className={active === index ? "highlight" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setActive(index)}
              onClick={() => choose(index)}
            >
              {option.icon}
              <span className="grow truncate">{option.label}</span>
              {index === selected && <Check size={16} />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
