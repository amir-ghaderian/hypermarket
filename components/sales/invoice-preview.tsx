"use client";

import { useState } from "react";
import SearchableSelect, { type SearchableOption } from "@/components/searchable-select";
import JalaliDateTimePicker, { parseJalaliDateTime } from "@/components/jalali-datetime-picker";

/**
 * پیش‌نمایش تمام‌صفحهٔ فاکتور فروش، پیش از ثبت نهایی.
 *
 * - فقط نمایش است: هیچ فاکتوری در این مرحله ثبت یا ذخیره نمی‌شود.
 * - همهٔ محاسبات از همان وضعیت فاکتور در صفحهٔ صدور می‌آید (تخفیف، جمع جزء، مبلغ نهایی).
 * - ویرایش‌های کوچک در همین صفحه انجام می‌شود: تغییر مشتری، اصلاح تاریخ/ساعت و
 *   رفتن به ردیف کالا برای اصلاح تعداد یا قیمت.
 * - چیدمان قابل چاپ است (کلاس print-area).
 */
export type PreviewCustomer = { name: string; phone: string | null; balance: number } | null;

export type PreviewLine = {
  variantId: string;
  name: string;
  code: string;
  variantLabel: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  listPrice: number;
  lineDiscount: number;
  lineTotal: number;
};

const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const money = (value: number) => `${fa(value)} تومان`;
const faDigits = (value: string) => value.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

function splitJalali(value: string) {
  const parts = parseJalaliDateTime(value);
  if (!parts) return { date: value || "—", time: "—" };
  return {
    date: faDigits(`${parts.jy}/${String(parts.jm).padStart(2, "0")}/${String(parts.jd).padStart(2, "0")}`),
    time: faDigits(`${String(parts.hh).padStart(2, "0")}:${String(parts.mm).padStart(2, "0")}`),
  };
}

export default function InvoicePreview({
  store,
  customer,
  customerOptions,
  onCustomerSelect,
  onCustomerSearch,
  customerSelectLabel,
  soldAtJalali,
  onSoldAtChange,
  invoiceNumberPreview,
  lines,
  totals,
  onEditLine,
  onBack,
  onIssue,
  busy,
  error,
}: {
  store: { storeName: string; phone: string; address: string };
  customer: PreviewCustomer;
  customerOptions: SearchableOption[];
  onCustomerSelect: (id: string) => void;
  onCustomerSearch: (value: string) => void;
  customerSelectLabel: React.ReactNode;
  soldAtJalali: string;
  onSoldAtChange: (value: string) => void;
  invoiceNumberPreview: string;
  lines: PreviewLine[];
  totals: {
    itemCount: number;
    quantity: number;
    subtotal: number;
    discount: number;
    discountPercent: number;
    total: number;
    paid: number;
    remaining: number;
  };
  onEditLine: (variantId: string) => void;
  onBack: () => void;
  onIssue: () => void;
  busy: boolean;
  error: string;
}) {
  const [editCustomer, setEditCustomer] = useState(false);
  const [editDate, setEditDate] = useState(false);
  const { date, time } = splitJalali(soldAtJalali);

  return (
    <div className="modal-backdrop preview-backdrop" role="dialog" aria-modal="true" aria-label="پیش‌نمایش فاکتور فروش">
      <div className="preview-sheet">
        <header className="preview-head">
          <div>
            <strong>پیش‌نمایش فاکتور فروش</strong>
            <small>این صفحه فقط برای بازبینی است؛ فاکتور هنوز ثبت نشده است.</small>
          </div>
          <div className="preview-head-actions">
            <button type="button" className="secondary-button" onClick={() => window.print()}>چاپ</button>
            <button type="button" className="icon-button" onClick={onBack} aria-label="بستن پیش‌نمایش">✕</button>
          </div>
        </header>

        <div className="preview-body print-area">
          <header className="invoice-store-header">
            <h1>{store.storeName}</h1>
            {store.phone && <p>تلفن: {faDigits(store.phone)}</p>}
            {store.address && <p>{store.address}</p>}
          </header>

          <div className="preview-cards">
            <section className="preview-card">
              <div className="preview-card-head">
                <h3>مشتری</h3>
                <button type="button" className="mini-button" onClick={() => setEditCustomer((current) => !current)} aria-expanded={editCustomer}>
                  ✎ {editCustomer ? "بستن" : "تغییر مشتری"}
                </button>
              </div>
              <dl className="preview-facts">
                <div><dt>نام</dt><dd>{customer?.name ?? "مشتری گذری (فروش نقدی)"}</dd></div>
                <div><dt>شماره تماس</dt><dd dir="ltr">{customer?.phone ? faDigits(customer.phone) : "—"}</dd></div>
                <div><dt>مانده حساب</dt><dd>{customer ? money(customer.balance) : "—"}</dd></div>
              </dl>
              {editCustomer && (
                <div className="preview-inline-editor">
                  <SearchableSelect
                    idPrefix="preview-customer"
                    label="تغییر مشتری فاکتور"
                    options={customerOptions}
                    onSelect={(id) => {
                      onCustomerSelect(id);
                      setEditCustomer(false);
                    }}
                    onSearchChange={onCustomerSearch}
                    valueLabel={customerSelectLabel}
                    searchPlaceholder="جست‌وجوی نام یا شماره موبایل…"
                    emptyText="مشتری‌ای با این جست‌وجو پیدا نشد."
                  />
                </div>
              )}
            </section>

            <section className="preview-card">
              <div className="preview-card-head">
                <h3>اطلاعات فاکتور</h3>
                <button type="button" className="mini-button" onClick={() => setEditDate((current) => !current)} aria-expanded={editDate}>
                  ✎ {editDate ? "بستن" : "تاریخ و ساعت"}
                </button>
              </div>
              <dl className="preview-facts">
                <div><dt>تاریخ</dt><dd>{date}</dd></div>
                <div><dt>ساعت</dt><dd>{time}</dd></div>
                <div><dt>شماره فاکتور</dt><dd className="invoice-number">{invoiceNumberPreview}</dd></div>
              </dl>
              <small className="preview-note">شمارهٔ فاکتور با ثبت نهایی صادر می‌شود و همان مقدار بالا خواهد بود.</small>
              {editDate && (
                <div className="preview-inline-editor">
                  <JalaliDateTimePicker
                    label="اصلاح تاریخ و ساعت فاکتور"
                    value={soldAtJalali}
                    onChange={onSoldAtChange}
                    hint="تاریخ شمسی و بر اساس منطقهٔ زمانی تهران (‎+۰۳:۳۰) ثبت می‌شود."
                  />
                </div>
              )}
            </section>
          </div>

          <section className="preview-card">
            <div className="preview-card-head">
              <h3>اقلام فاکتور</h3>
              <button type="button" className="mini-button" onClick={onBack}>✎ اصلاح اقلام</button>
            </div>
            <div className="preview-table-wrap">
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>کالا</th>
                    <th>تعداد</th>
                    <th>قیمت واحد</th>
                    {totals.discount > 0 && <th>تخفیف قلم</th>}
                    <th>مبلغ قلم</th>
                    <th aria-label="اصلاح" />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.variantId}>
                      <td data-label="کالا">
                        <strong>{line.name}</strong>
                        <small>{line.code}{line.variantLabel ? ` · ${line.variantLabel}` : ""}{line.unit ? ` · ${line.unit}` : ""}</small>
                      </td>
                      <td data-label="تعداد">{fa(line.quantity)}</td>
                      <td data-label="قیمت واحد">
                        {money(line.unitPrice)}
                        {line.unitPrice !== line.listPrice && (
                          <small>قیمت کالا: {money(line.listPrice)}</small>
                        )}
                      </td>
                      {totals.discount > 0 && <td data-label="تخفیف قلم">{money(line.lineDiscount)}</td>}
                      <td data-label="مبلغ قلم"><strong>{money(line.lineTotal)}</strong></td>
                      <td className="preview-row-edit">
                        <button type="button" className="mini-button" onClick={() => onEditLine(line.variantId)} aria-label={`اصلاح ${line.name}`}>✎</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="preview-card preview-summary">
            <h3>جمع فاکتور</h3>
            <div className="totals">
              <div><span>تعداد اقلام</span><strong>{fa(totals.itemCount)} قلم</strong></div>
              <div><span>مجموع تعداد</span><strong>{fa(totals.quantity)}</strong></div>
              <div><span>جمع جزء</span><strong>{money(totals.subtotal)}</strong></div>
              {totals.discount > 0 && (
                <div><span>تخفیف ({fa(totals.discountPercent)}٪)</span><strong>{money(totals.discount)}</strong></div>
              )}
              <div className="grand-total"><span>مبلغ قابل پرداخت</span><strong>{money(totals.total)}</strong></div>
              {customer && (
                <>
                  <div><span>مبلغ پرداخت‌شده</span><strong>{money(totals.paid)}</strong></div>
                  <div><span>مانده بدهی این فاکتور</span><strong>{money(totals.remaining)}</strong></div>
                </>
              )}
            </div>
          </section>
        </div>

        <footer className="preview-actions">
          {error && <div className="notice error-notice">{error}</div>}
          <div className="preview-action-buttons">
            <button type="button" className="secondary-button" onClick={onBack} disabled={busy}>بازگشت و اصلاح</button>
            <button type="button" className="primary-button" onClick={onIssue} disabled={busy}>
              {busy ? "در حال ثبت…" : "ثبت و صدور فاکتور"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
