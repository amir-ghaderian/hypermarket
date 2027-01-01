"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeFaText } from "@/lib/fa-search";

/**
 * انتخابگر کالا برای فاکتور فروش (نسخهٔ موبایل‌محور).
 *
 * - روی موبایل به‌صورت شیت تمام‌قد باز می‌شود و روی دسکتاپ همان شیت وسط‌چین است.
 * - جست‌وجوی زنده روی نام، کد، واریانت، واحد و دستهٔ کالا (با یکسان‌سازی متن فارسی).
 * - با انتخاب کالا، انتخابگر بسته می‌شود و کالا به فاکتور اضافه می‌شود.
 * - کالاهای ناموجود نمایش داده می‌شوند ولی قابل انتخاب نیستند.
 * - بهای خرید فقط برای کاربران مجاز (مدیر) نشان داده می‌شود.
 */
export type PickerProduct = {
  variant_id: string;
  product_code: string | null;
  product_name: string | null;
  variant_label: string | null;
  sale_unit: string | null;
  sale_price: number | null;
  quantity: number | null;
  /** بهای خرید؛ فقط برای کاربران مجاز (مدیر) مقدار دارد. */
  purchase_price: number | null;
  category: string | null;
};

const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const money = (value: number) => `${fa(value)} تومان`;

export default function ProductPicker({
  products,
  onSelect,
  onClose,
  canSeeCost = false,
}: {
  products: PickerProduct[];
  onSelect: (product: PickerProduct) => void;
  onClose: () => void;
  canSeeCost?: boolean;
}) {
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  // قفل اسکرول پس‌زمینه، بستن با Escape و آماده‌سازی کادر جست‌وجو.
  // (این انتخابگر هنگام باز بودن رندر می‌شود، پس جست‌وجو همیشه از خالی شروع می‌شود.)
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    const timer = window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 30);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      window.clearTimeout(timer);
    };
  }, [onClose]);

  const normalizedSearch = normalizeFaText(search.trim());
  const available = useMemo(
    () => products.filter((product) => (product.quantity ?? 0) >= 1).length,
    [products],
  );
  const visible = useMemo(() => {
    if (!normalizedSearch) return products;
    return products.filter((product) =>
      normalizeFaText(
        `${product.product_name ?? ""} ${product.product_code ?? ""} ${product.variant_label ?? ""} ${product.sale_unit ?? ""} ${product.category ?? ""}`,
      ).includes(normalizedSearch),
    );
  }, [products, normalizedSearch]);

  return (
    <div className="picker-backdrop" onClick={onClose} role="presentation">
      <section
        className="picker-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="انتخاب کالا"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="picker-head">
          <div>
            <h2>انتخاب کالا</h2>
            <p>{fa(available)} کالای موجود از {fa(products.length)} قلم کالا</p>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="بستن انتخابگر کالا">✕</button>
        </header>
        <div className="picker-search">
          <input
            ref={searchRef}
            className="search-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="نام یا کد کالا را بنویسید…"
            aria-label="جست‌وجوی کالا"
            autoComplete="off"
            inputMode="search"
          />
          <span className="picker-count">{fa(visible.length)} مورد</span>
        </div>
        <div className="picker-list">
          {visible.map((product) => {
            const stock = product.quantity ?? 0;
            const outOfStock = stock < 1;
            return (
              <button
                key={product.variant_id}
                type="button"
                className="picker-row"
                disabled={outOfStock}
                onClick={() => {
                  onSelect(product);
                  onClose();
                }}
              >
                <span className="picker-main">
                  <strong>{product.product_name || "کالای بدون نام"}</strong>
                  <small>
                    {product.product_code || "—"}
                    {product.variant_label ? ` · ${product.variant_label}` : ""}
                    {product.sale_unit ? ` · ${product.sale_unit}` : ""}
                  </small>
                </span>
                <span className="picker-meta">
                  <b>{money(Number(product.sale_price ?? 0))}</b>
                  <small className={outOfStock ? "stock-empty" : ""}>
                    {outOfStock ? "ناموجود" : `موجودی ${fa(stock)}`}
                  </small>
                  {canSeeCost && typeof product.purchase_price === "number" && (
                    <small className="picker-cost">بهای خرید {money(product.purchase_price)}</small>
                  )}
                </span>
              </button>
            );
          })}
          {visible.length === 0 && (
            <div className="picker-empty">کالایی با این نام یا کد پیدا نشد.</div>
          )}
        </div>
      </section>
    </div>
  );
}
