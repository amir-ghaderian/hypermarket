"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * کادر انتخاب با جست‌وجوی داخلی و منوی بازشونده (Searchable Dropdown).
 *
 * - در حالت عادی فقط کادر انتخاب دیده می‌شود.
 * - با کلیک، منوی بازشونده با کادر جست‌وجو در بالا نمایش داده می‌شود.
 * - فهرست، اسکرول داخلی دارد و با کلیک بیرون یا Escape بسته می‌شود.
 * - بدون هیچ وابستگی بیرونی؛ فقط React.
 */

export type SearchableOption = {
  id: string;
  /** متن جست‌وجو (نام، کد، …) — جست‌وجو روی همین متن انجام می‌شود. */
  searchText: string;
  /** محتوای ردیف در منو */
  content: ReactNode;
  disabled?: boolean;
};

/** یکسان‌سازی متن برای جست‌وجو: ارقام فارسی/عربی، ی/ک عربی و نیم‌فاصله */
function normalize(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, "")
    .toLowerCase();
}

const countOf = (value: number) => new Intl.NumberFormat("fa-IR").format(value);

export default function SearchableSelect({
  label,
  options,
  onSelect,
  valueLabel,
  searchPlaceholder,
  emptyText,
  hint,
  idPrefix = "ssel",
  onSearchChange,
}: {
  label: string;
  options: SearchableOption[];
  onSelect: (id: string) => void;
  valueLabel: ReactNode;
  searchPlaceholder: string;
  emptyText: string;
  hint?: ReactNode;
  idPrefix?: string;
  /** در صورت نیاز برای جست‌وجوی سمت سرور (اختیاری) */
  onSearchChange?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // جای منو و ارتفاع آن طوری تعیین می‌شود که همیشه داخل دید بماند (موبایل و دسکتاپ).
  const [menuPlacement, setMenuPlacement] = useState<{ above: boolean; maxHeight: number }>({ above: false, maxHeight: 420 });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  // در ref نگه داشته می‌شود تا تغییر هویت تابع، افکت باز شدن منو را دوباره اجرا نکند.
  const searchChangeRef = useRef(onSearchChange);

  useEffect(() => {
    searchChangeRef.current = onSearchChange;
  }, [onSearchChange]);

  // بستن منو با کلیک بیرون یا کلید Escape
  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("touchstart", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("touchstart", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  // با هر بار باز شدن، جست‌وجو خالی و کادر جست‌وجو آمادهٔ تایپ است
  useEffect(() => {
    // فقط با باز/بسته شدن منو اجرا می‌شود؛ نه با هر رندر والد.
    if (!open) return;
    setSearch("");
    // فهرست هنگام باز شدن دوباره از سرور خوانده می‌شود تا همهٔ گزینه‌ها در دسترس باشند.
    searchChangeRef.current?.("");
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const above = spaceBelow < 260 && spaceAbove > spaceBelow;
      const space = above ? spaceAbove : spaceBelow;
      setMenuPlacement({ above, maxHeight: Math.max(180, Math.min(460, space)) });
    }
    searchRef.current?.focus({ preventScroll: true });
  }, [open]);

  const normalizedSearch = normalize(search.trim());

  const visibleOptions = useMemo(
    () => (normalizedSearch ? options.filter((option) => normalize(option.searchText).includes(normalizedSearch)) : options),
    [options, normalizedSearch],
  );

  return (
    <div className="ssel" ref={wrapRef}>
      <span className="ssel-label" id={`${idPrefix}-label`}>{label}</span>
      <button
        type="button"
        className="ssel-field"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${idPrefix}-label`}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={`ssel-value${open ? "" : " closed"}`}>{valueLabel}</span>
        <span className="ssel-caret" aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {hint && <small className="ssel-hint">{hint}</small>}
      {open && (
        <div className={`ssel-menu${menuPlacement.above ? " above" : ""}`} style={{ maxHeight: menuPlacement.maxHeight }} role="dialog" aria-label={label}>
          <input
            ref={searchRef}
            className="ssel-search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              searchChangeRef.current?.(event.target.value);
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            autoComplete="off"
          />
          <div className="ssel-count">{countOf(visibleOptions.length)} مورد</div>
          <div className="ssel-list" role="listbox" aria-label={label}>
            {visibleOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={false}
                className="ssel-option"
                disabled={option.disabled}
                onClick={() => {
                  onSelect(option.id);
                  setOpen(false);
                }}
              >
                {option.content}
              </button>
            ))}
            {visibleOptions.length === 0 && <div className="ssel-empty">{emptyText}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
