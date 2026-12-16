"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StoreName from "@/components/store-name";

type InvoiceRow = { id: number; invoice_number: string; total_amount: number; discount: number; paid_amount: number; notes: string | null; sold_at: string; seller_name: string | null; customer_name: string | null; line_count: number; voided_at: string | null };
type InvoiceDetail = InvoiceRow & { customer_id: number | null; customer_phone: string | null; created_by: number | null; items: { variant_id: string; product_name: string; product_code: string; variant_label: string; sale_unit: string; quantity: number; unit_price: number }[] };
type Customer = { id: number; name: string; phone: string | null };
type Product = { variant_id: string; product_name: string; product_code: string | null; variant_label: string | null; sale_unit: string | null; sale_price: number | null };
const money = (v: number) => `${new Intl.NumberFormat("fa-IR").format(v)} تومان`;
const fa = (v: number) => new Intl.NumberFormat("fa-IR").format(v);
/** تقسیم دقیق مبلغ تخفیف فاکتور بین اقلام، بدون باقی‌ماندهٔ گم‌شده. */
function allocateLineDiscounts(grosses: number[], discount: number) {
  const subtotal = grosses.reduce((sum, value) => sum + value, 0);
  const target = Math.max(0, Math.min(subtotal, Math.round(discount)));
  const parts = grosses.map((gross, index) => {
    const exact = subtotal > 0 ? (gross * target) / subtotal : 0;
    const base = Math.floor(exact);
    return { index, base, fraction: exact - base };
  });
  let rest = target - parts.reduce((sum, part) => sum + part.base, 0);
  for (const part of [...parts].sort((a, b) => b.fraction - a.fraction)) {
    if (rest <= 0) break;
    part.base += 1; rest -= 1;
  }
  return parts.sort((a, b) => a.index - b.index).map((part) => part.base);
}
function unitPricesAfterDiscount(items: { quantity: number; unit_price: number }[], discounts: number[]) {
  return items.map((item, index) => {
    const lineTotal = Number(item.quantity) * Number(item.unit_price) - (discounts[index] ?? 0);
    return item.quantity ? lineTotal / Number(item.quantity) : Number(item.unit_price);
  });
}
const todayTehran = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export default function InvoicesPage() {
  const today = todayTehran();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<InvoiceDetail | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<InvoiceDetail["items"]>([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [paid, setPaid] = useState(0);
  const [customerId, setCustomerId] = useState("");
  const [newVariantId, setNewVariantId] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(rangeFrom = from, rangeTo = to) {
    const response = await fetch(`/api/sales?from=${rangeFrom}&to=${rangeTo}`, { cache: "no-store" });
    if (response.status === 401) { location.href = "/admin/login"; return; }
    if (response.status === 403) { location.href = "/admin"; return; }
    const data = await response.json();
    setRows(data.invoices ?? []);
    setError(data.message ?? "");
  }
  useEffect(() => {
    void load();
    Promise.all([fetch("/api/customers", { cache: "no-store" }).then((r) => r.json()), fetch("/api/inventory", { cache: "no-store" }).then((r) => r.json())]).then(([customerData, inventoryData]) => {
      setCustomers(customerData.customers ?? []); setProducts(inventoryData.items ?? []);
    }).catch(() => undefined);
  }, []);

  async function openInvoice(id: number) {
    setError("");
    const response = await fetch(`/api/sales?id=${id}`, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) { setError(data.message ?? "دریافت جزئیات فاکتور ناموفق بود."); return; }
    setSelected(data.invoice);
    setEditing(false);
  }
  function beginEdit() {
    if (!selected || selected.voided_at) return;
    setLines(selected.items.map((item) => ({ ...item })));
    const selectedGross = selected.items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0);
    setDiscountPercent(selectedGross > 0 ? Number((Number(selected.discount) / selectedGross * 100).toFixed(2)) : 0);
    setPaid(Number(selected.paid_amount));
    setCustomerId(selected.customer_id ? String(selected.customer_id) : ""); setEditing(true);
  }
  function addLine() {
    const product = products.find((row) => row.variant_id === newVariantId);
    if (!product) return;
    setLines((current) => [...current, { variant_id: product.variant_id, product_name: product.product_name ?? "کالای نامشخص", product_code: product.product_code ?? "", variant_label: product.variant_label ?? "", sale_unit: product.sale_unit ?? "", quantity: 1, unit_price: Number(product.sale_price ?? 0) }]);
    setNewVariantId("");
  }
  async function saveEdit() {
    if (!selected) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/sales", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saleId: selected.id, requestId: crypto.randomUUID(), customerId: customerId || null, discountPercent: appliedPercent, paidAmount: paid, items: lines.map((item) => ({ variantId: item.variant_id, quantity: item.quantity, unitPrice: item.unit_price })) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "ویرایش فاکتور انجام نشد.");
      await load(); await openInvoice(selected.id); setEditing(false);
    } catch (e) { setError(e instanceof Error ? e.message : "ویرایش فاکتور انجام نشد."); }
    finally { setBusy(false); }
  }
  async function voidInvoice(row: InvoiceRow) {
    if (!window.confirm(`فاکتور ${row.invoice_number} باطل شود؟ موجودی اقلام به انبار بازمی‌گردد.`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/sales", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saleId: row.id, requestId: crypto.randomUUID() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? "ابطال فاکتور انجام نشد.");
      if (selected?.id === row.id) await openInvoice(row.id);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "ابطال فاکتور انجام نشد."); }
    finally { setBusy(false); }
  }
  const gross = lines.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0);
  const appliedPercent = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  const appliedDiscount = Math.round(gross * appliedPercent / 100);
  const total = Math.max(0, gross - appliedDiscount);
  const lineDiscounts = allocateLineDiscounts(lines.map((item) => Number(item.quantity) * Number(item.unit_price)), appliedDiscount);
  const lineUnitPrices = unitPricesAfterDiscount(lines, lineDiscounts);
  const detailItems = selected?.items ?? [];
  const detailGross = detailItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price), 0);
  const detailDiscount = Number(selected?.discount ?? 0);
  const detailLineDiscounts = allocateLineDiscounts(detailItems.map((item) => Number(item.quantity) * Number(item.unit_price)), detailDiscount);
  const detailUnitPrices = unitPricesAfterDiscount(detailItems, detailLineDiscounts);
  const activeDiscount = editing ? appliedDiscount : detailDiscount;
  const activeLineDiscounts = editing ? lineDiscounts : detailLineDiscounts;
  const activeUnitPrices = editing ? lineUnitPrices : detailUnitPrices;
  const activePercent = editing ? appliedPercent : (detailGross > 0 ? Math.round(detailDiscount / detailGross * 10000) / 100 : 0);
  const showDiscountColumn = rows.some((row) => Number(row.discount) > 0);

  return <main className="app-shell" dir="rtl"><aside className="sidebar"><Link className="brand" href="/admin"><span className="brand-mark">ف</span><span><strong><StoreName /></strong><small>مدیریت فروشگاه</small></span></Link><div className="menu-caption">گزارش‌ها</div><nav className="side-menu"><Link className="menu-item" href="/admin">⌂ <span>داشبورد</span></Link><Link className="menu-item active" href="/admin/invoices">▤ <span>فاکتورها</span></Link></nav></aside><section className="main-panel"><header className="topbar"><div><div className="breadcrumb">گزارش‌ها / فاکتورها</div><h1>فاکتورهای فروش</h1></div><Link className="text-link" href="/admin">بازگشت ←</Link></header><div className="dashboard-content"><section className="section-block"><div className="section-heading"><div><h2>فهرست فاکتورها</h2><p>مشاهدهٔ جزئیات، ویرایش یا ابطال فاکتورهای ثبت‌شده</p></div><div className="date-filters"><label>از<input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label>تا<input type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label><button className="secondary-button" onClick={() => void load()}>اعمال</button></div></div>{error && <div className="notice error-notice">{error}</div>}<div className="table-wrap"><table><thead><tr><th>شماره</th><th>زمان</th><th>مشتری</th><th>فروشنده</th><th>اقلام</th>{showDiscountColumn && <><th>جمع جزء (قبل از تخفیف)</th><th>تخفیف</th></>}<th>مبلغ نهایی</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{rows.map((row) => <tr key={row.invoice_number}><td>{row.invoice_number}</td><td>{new Date(row.sold_at).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</td><td>{row.customer_name ?? "فروش نقدی"}</td><td>{row.seller_name ?? "—"}</td><td>{fa(row.line_count)}</td>{showDiscountColumn && <><td>{money(Number(row.total_amount) + Number(row.discount))}</td><td>{money(row.discount)}</td></>}<td>{money(row.total_amount)}</td><td>{row.voided_at ? "باطل‌شده" : "فعال"}</td><td><button className="text-button" onClick={() => void openInvoice(row.id)}>جزئیات</button>{!row.voided_at && <button className="text-button" disabled={busy} onClick={() => void voidInvoice(row)}>ابطال</button>}</td></tr>)}{rows.length === 0 && <tr><td colSpan={showDiscountColumn ? 10 : 8}>برای این بازه فاکتوری ثبت نشده است.</td></tr>}</tbody></table></div></section></div></section>
    {selected && <div className="modal-backdrop"><div className="modal-card invoice-card"><button type="button" className="modal-close" onClick={() => setSelected(null)}>×</button><h2>جزئیات فاکتور {selected.invoice_number}</h2><p>تاریخ: {new Date(selected.sold_at).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</p><p>مشتری: {selected.customer_name ?? "مشتری گذری"}{selected.customer_phone ? ` · ${selected.customer_phone}` : ""}</p><p>فروشنده: {selected.seller_name ?? "—"}</p>{selected.voided_at && <div className="notice error-notice">این فاکتور باطل شده است.</div>}<div className="invoice-lines">{(editing ? lines : selected.items).map((item, index) => <div key={`${item.variant_id}-${index}`}><span>{item.product_name} {item.variant_label} {item.sale_unit}</span>{editing ? <><label>تعداد<input type="number" min="1" value={item.quantity} onChange={(e) => setLines((current) => current.map((line, i) => i === index ? { ...line, quantity: Number(e.target.value) } : line))}/></label><label>قیمت واحد<input type="number" min="0" value={item.unit_price} onChange={(e) => setLines((current) => current.map((line, i) => i === index ? { ...line, unit_price: Number(e.target.value) } : line))}/></label>{activeDiscount > 0 && <small>قیمت نهایی واحد: {money(activeUnitPrices[index] ?? item.unit_price)}</small>}<button type="button" className="text-button" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>حذف قلم</button></> : <><span>{fa(item.quantity)} × <br/>قیمت اولیهٔ واحد: <strong>{money(item.unit_price)}</strong>{activeDiscount > 0 && <><br/>قیمت نهاییٔ واحد: <strong>{money(activeUnitPrices[index] ?? item.unit_price)}</strong></>}</span><strong>{money(Number(item.quantity) * Number(item.unit_price) - (activeLineDiscounts[index] ?? 0))}</strong></>}</div>)}</div>{editing && <><label>افزودن کالا<select value={newVariantId} onChange={(e) => setNewVariantId(e.target.value)}><option value="">انتخاب کالا…</option>{products.map((product) => <option key={product.variant_id} value={product.variant_id}>{product.product_name} · {product.variant_label} · {product.product_code}</option>)}</select></label><button type="button" className="secondary-button" onClick={addLine} disabled={!newVariantId}>افزودن قلم</button><label>مشتری<select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">مشتری گذری</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ""}</option>)}</select></label><label>تخفیف فاکتور (درصد)<input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(e) => setDiscountPercent(Number(e.target.value))}/></label>{appliedDiscount > 0 && <small>مبلغ تخفیف: {money(appliedDiscount)}</small>}<label>مبلغ پرداخت‌شده<input type="number" min="0" max={total} value={paid} onChange={(e) => setPaid(Number(e.target.value))}/></label></>}{activeDiscount > 0 && <p>تخفیف ({fa(activePercent)}٪): {money(activeDiscount)}</p>}<h3>مبلغ نهایی: {money(editing ? total : selected.total_amount)}</h3><p>پرداختی: {money(editing ? paid : selected.paid_amount)}</p><p>مانده: {money(Math.max(0, (editing ? total : selected.total_amount) - (editing ? paid : selected.paid_amount)))}</p><div className="modal-actions">{!editing && !selected.voided_at && <button type="button" className="primary-button" onClick={beginEdit}>ویرایش</button>}{editing && <><button type="button" className="primary-button" disabled={busy || lines.length === 0} onClick={() => void saveEdit()}>{busy ? "در حال ذخیره…" : "ذخیرهٔ تغییرات"}</button><button type="button" className="secondary-button" onClick={() => setEditing(false)}>انصراف</button></>}{selected.voided_at === null && !editing && <button type="button" className="secondary-button" disabled={busy} onClick={() => void voidInvoice(selected)}>ابطال فاکتور</button>}<button type="button" className="text-button" onClick={() => setSelected(null)}>بستن</button></div></div></div>}
  </main>;
}
