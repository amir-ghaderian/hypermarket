"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type Sale = { id: number; invoice_number: string; customer_id: number | null; total_amount: number; sold_at: string };
type SaleItem = { id: number; variant_id: string; product_name: string | null; product_code: string | null; variant_label: string | null; sale_unit: string | null; quantity: number; returned_quantity: number; unit_price: number };
type ReturnRow = { id: number; return_number: string; total_amount: number; returned_at: string };
type Details = { sale: Sale; customerName: string | null; items: SaleItem[]; returns: ReturnRow[] };
const money = (n: number) => `${new Intl.NumberFormat("fa-IR").format(n)} تومان`;

export default function SalesReturnsPage() {
  const [query, setQuery] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [details, setDetails] = useState<Details | null>(null);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function search() {
    setMessage(""); setDetails(null); setConfirm(false);
    const response = await fetch(`/api/sales-returns?q=${encodeURIComponent(query)}`);
    if (response.status === 401) { location.href = "/admin/login"; return; }
    const data = await response.json();
    if (!response.ok) { setMessage(data.message); return; }
    setSales(data.sales ?? []);
  }
  async function selectSale(sale: Sale) {
    const response = await fetch(`/api/sales-returns?saleId=${sale.id}`);
    if (response.status === 401) { location.href = "/admin/login"; return; }
    const data = await response.json();
    if (!response.ok) { setMessage(data.message); return; }
    setDetails(data); setQuantities({}); setMessage(""); setConfirm(false);
  }
  const selected = useMemo(() => details?.items.map((item) => ({
    item,
    qty: Number(quantities[item.id] ?? 0),
    returnedBefore: item.returned_quantity,
  })).filter((row) => row.qty > 0) ?? [], [details, quantities]);
  const total = selected.reduce((sum, row) => sum + row.qty * Number(row.item.unit_price), 0);

  async function submit() {
    if (!details || !selected.length) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/sales-returns", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ saleId: details.sale.id, notes, items: selected.map(({ item, qty }) => ({ saleItemId: item.id, quantity: qty })) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message);
      setMessage(`برگشت با شمارهٔ ${data.returnNumber} ثبت شد.`); setQuantities({}); setConfirm(false);
      await selectSale(details.sale);
    } catch (error) { setMessage(error instanceof Error ? error.message : "ثبت برگشت ناموفق بود."); }
    finally { setBusy(false); }
  }

  return <main className="dashboard-content" dir="rtl">
    <header className="topbar"><div><div className="breadcrumb">پنل / برگشت از فروش</div><h1>ثبت برگشت از فروش</h1></div><Link href="/admin">بازگشت به داشبورد</Link></header>
    <section className="section-block">
      <h2>جستجوی فاکتور فروش</h2>
      <div className="date-filters"><input className="search-input" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void search(); }} placeholder="شماره فاکتور" aria-label="شماره فاکتور"/><button className="primary-button" onClick={() => void search()}>جستجو</button></div>
      {sales.length > 0 && <div className="table-wrap"><table><thead><tr><th>شماره فاکتور</th><th>تاریخ</th><th>مبلغ</th><th /></tr></thead><tbody>{sales.map((sale) => <tr key={sale.id}><td>{sale.invoice_number}</td><td>{new Date(sale.sold_at).toLocaleDateString("fa-IR")}</td><td>{money(Number(sale.total_amount))}</td><td><button className="secondary-button" onClick={() => void selectSale(sale)}>انتخاب</button></td></tr>)}</tbody></table></div>}
    </section>
    {details && <section className="section-block">
      <h2>فاکتور {details.sale.invoice_number}</h2>
      <p>تاریخ: {new Date(details.sale.sold_at).toLocaleString("fa-IR")} · مشتری: {details.customerName ?? "بدون مشتری ثبت‌شده"} · مبلغ: {money(Number(details.sale.total_amount))}</p>
      {details.returns.length > 0 && <p>برگشت‌های قبلی: {details.returns.map((r) => `${r.return_number} (${money(Number(r.total_amount))})`).join("، ")}</p>}
      <div className="table-wrap"><table><thead><tr><th>کالا</th><th>مشخصات تنوع</th><th>فروخته‌شده</th><th>برگشت قبلی</th><th>قابل برگشت</th><th>تعداد برگشتی</th><th>مبلغ</th></tr></thead><tbody>{details.items.map((item) => {const available=Math.max(0,item.quantity-item.returned_quantity);const qty=Number(quantities[item.id]??0);return <tr key={item.id}><td>{item.product_name ?? "کالای نامشخص"}{item.product_code && <small className="block">کد: {item.product_code}</small>}</td><td>{[item.variant_label,item.sale_unit].filter(Boolean).join(" · ") || "—"}</td><td>{item.quantity}</td><td>{item.returned_quantity}</td><td>{available}</td><td><input aria-label="تعداد برگشتی" type="number" min="0" max={available} value={quantities[item.id]??"0"} onChange={(e)=>setQuantities({...quantities,[item.id]:e.target.value})}/></td><td>{money(qty*item.unit_price)}</td></tr>})}</tbody></table></div>
      <label className="form-label">توضیح برگشت<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}/></label>
      <strong>جمع برگشت: {money(total)}</strong>
      {!confirm ? <button className="primary-button" disabled={!selected.length || selected.some((r) => r.qty > r.item.quantity-r.item.returned_quantity || !Number.isInteger(r.qty))} onClick={() => setConfirm(true)}>مرور و تأیید</button> : <div className="section-block"><p>تعداد {selected.reduce((s, r) => s + r.qty, 0)} قلم با مبلغ {money(total)} برای برگشت ثبت شود؟</p><button className="primary-button" disabled={busy} onClick={() => void submit()}>{busy ? "در حال ثبت…" : "تأیید نهایی برگشت"}</button><button className="secondary-button" onClick={() => setConfirm(false)}>ویرایش</button></div>}
    </section>}
    {message && <p role="status" className="notice">{message}</p>}
  </main>;
}
