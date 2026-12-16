"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StoreName from "@/components/store-name";
import JalaliDateTimePicker, { jalaaliToTehranDate, tehranNowJalali } from "@/components/jalali-datetime-picker";
import SearchableSelect from "@/components/searchable-select";

// کالا و موجودی از Supabase (همان منبع صفحهٔ موجودی)
type Product = {
  variant_id: string;
  product_code: string | null;
  product_name: string | null;
  category: string | null;
  variant_label: string | null;
  sale_unit: string | null;
  sale_price: number | null;
  quantity: number | null;
  has_balance: boolean;
};
type CartLine = { product: Product; quantity: number };
type InvoiceItem = {
  name: string;
  productCode: string;
  variantLabel: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountedUnitPrice: number;
  lineDiscount: number;
  lineTotal: number;
};
type Invoice = {
  id: number;
  invoiceNumber: string;
  soldAt: string;
  subtotal: number;
  total: number;
  discount: number;
  discountPercent: number;
  paid: number;
  remaining: number;
  customerName: string | null;
  items: InvoiceItem[];
};
type StoreInfo = { storeName: string; phone: string; address: string };
type Customer = { id: number; name: string; phone: string | null; balance: number; notes?: string | null };

const money = (v: number) => `${new Intl.NumberFormat("fa-IR").format(v)} تومان`;
const fa = (v: number) => new Intl.NumberFormat("fa-IR").format(v);
function priceCart(cart: CartLine[], discount: number) {
  const subtotal = cart.reduce((sum, line) => sum + Number(line.product.sale_price ?? 0) * line.quantity, 0);
  let remainder = Math.max(0, Math.min(subtotal, Math.round(discount)));
  const priced = cart.map((line, index) => {
    const gross = Number(line.product.sale_price ?? 0) * line.quantity;
    const exact = subtotal ? (gross * remainder) / subtotal : 0;
    const lineDiscount = Math.floor(exact);
    return { index, gross, lineDiscount, fraction: exact - lineDiscount };
  });
  let undistributed = Math.max(0, Math.round(remainder) - priced.reduce((sum, row) => sum + row.lineDiscount, 0));
  for (const row of [...priced].sort((a, b) => b.fraction - a.fraction)) {
    if (!undistributed) break;
    row.lineDiscount += 1;
    undistributed -= 1;
  }
  return priced.map((row) => {
    const line = cart[row.index];
    const unitPrice = Number(line.product.sale_price ?? 0);
    const lineTotal = row.gross - row.lineDiscount;
    return { line, unitPrice, discountedUnitPrice: line.quantity ? lineTotal / line.quantity : unitPrice, lineDiscount: row.lineDiscount, lineTotal };
  });
}

function newRequestId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4${Math.random()
    .toString(16)
    .slice(2, 6)}`;
}

export default function SalesPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountPercent, setDiscountPercent] = useState("0");
  // مقدار شمسی به قالب YYYY/MM/DD HH:mm؛ پیش‌فرض: تاریخ و ساعت فعلی تهران.
  const [soldAtJalali, setSoldAtJalali] = useState(() => tehranNowJalali());
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [store, setStore] = useState<StoreInfo>({ storeName: "فروشگاه", phone: "", address: "" });
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  // مشتری انتخاب‌شده برای نمایش در پنل فاکتور (شناسهٔ ارسالی به API همان customerId است).
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [paid, setPaid] = useState("");
  // یک شناسهٔ یکتا برای هر تلاش ثبت؛ تا موفقیت ثابت می‌ماند تا ارسال مجدد، فاکتور را دوباره ثبت نکند.
  const requestIdRef = useRef<string>(newRequestId());

  async function load() {
    const r = await fetch("/api/inventory", { cache: "no-store" });
    if (r.status === 401) {
      location.href = "/admin/login";
      return;
    }
    const d = await r.json();
    if (r.ok && d.success) setProducts(d.items);
    else setError(d.message);
  }

  useEffect(() => {
    void load();
    if (new URLSearchParams(window.location.search).get("new-product") === "1") setAddOpen(true);
    fetch("/api/store").then((response) => response.json()).then((data) => { if (data.store) setStore(data.store); }).catch(() => undefined);
    loadCustomers("");
  }, []);

  async function loadCustomers(search: string) {
    const response = await fetch(`/api/customers?q=${encodeURIComponent(search)}`, { cache: "no-store" });
    const data = await response.json();
    if (response.ok && data.customers) setCustomers(data.customers);
  }

  // جست‌وجوی سمت سرور فقط برای پوشش کل مشتریان (فهرست محلی هم فوراً فیلتر می‌شود).
  const customerSearchTimer = useRef<number | null>(null);
  function handleCustomerSearch(value: string) {
    if (customerSearchTimer.current) window.clearTimeout(customerSearchTimer.current);
    customerSearchTimer.current = window.setTimeout(() => { void loadCustomers(value); }, 300);
  }

  const parsedDiscount = Number.isFinite(Number(discountPercent || 0))
    ? Math.max(0, Math.min(100, Number(discountPercent || 0)))
    : 0;

  // گزینه‌های منوی انتخاب کالا: نام، کد، واریانت، واحد و دستهٔ کالا در متن جست‌وجو هستند.
  const productOptions = useMemo(
    () =>
      products.map((p) => {
        const salePrice = Number(p.sale_price ?? 0);
        const discountedPrice = Math.round(salePrice * (100 - parsedDiscount) / 100);
        return {
          id: p.variant_id,
          searchText: `${p.product_name ?? ""} ${p.product_code ?? ""} ${p.variant_label ?? ""} ${p.sale_unit ?? ""} ${p.category ?? ""}`,
          disabled: (p.quantity ?? 0) < 1,
          content: (
            <>
              <span><strong>{p.product_code || "—"} · {p.product_name || "—"}</strong><small>{p.variant_label || "—"} · {p.sale_unit || "—"}</small></span>
              <span className="pick-meta"><b>قیمت اولیه: {money(salePrice)}</b>{parsedDiscount > 0 && <small>پس از تخفیف: {money(discountedPrice)}</small>}<small>موجودی {fa(p.quantity ?? 0)} {p.sale_unit || ""}</small></span>
            </>
          ),
        };
      }),
    [products, parsedDiscount],
  );

  // گزینه‌های منوی انتخاب مشتری (مشتری گذری همیشه گزینهٔ اول است)
  const customerOptions = useMemo(
    () => [
      {
        id: "walk-in",
        searchText: "مشتری گذری فروش نقدی",
        content: <span className="customer-card-main"><strong>مشتری گذری</strong><small>فروش نقدی، بدون ثبت مانده حساب</small></span>,
      },
      ...customers.map((customer) => ({
        id: String(customer.id),
        searchText: `${customer.name} ${customer.phone ?? ""}`,
        content: (
          <>
            <span className="customer-card-main"><strong>{customer.name}</strong><small dir="ltr">{customer.phone || "بدون شماره تماس"}</small></span>
            <span className="customer-card-meta"><small>مانده: {money(customer.balance)}</small></span>
          </>
        ),
      })),
    ],
    [customers],
  );

  const availableProductsCount = products.filter((p) => (p.quantity ?? 0) >= 1).length;

  const subtotal = cart.reduce((sum, line) => sum + (line.product.sale_price ?? 0) * line.quantity, 0);
  const parsedDiscountPercent = Number(discountPercent || 0);
  const appliedDiscount = Number.isFinite(parsedDiscountPercent) ? Math.round(subtotal * Math.max(0, Math.min(100, parsedDiscountPercent)) / 100) : 0;
  const total = Math.max(0, subtotal - appliedDiscount);
  const pricedCart = useMemo(() => priceCart(cart, appliedDiscount), [cart, appliedDiscount]);

  function add(product: Product) {
    if (!product.variant_id) return;
    setCart((rows) => {
      const row = rows.find((item) => item.product.variant_id === product.variant_id);
      if (row) {
        return rows.map((item) =>
          item.product.variant_id === product.variant_id
            ? { ...item, quantity: Math.min(item.quantity + 1, product.quantity ?? 0) }
            : item,
        );
      }
      // مقدار پیش‌فرض هر ردیف = ۱ (واحد بر اساس sale_unit همان واریانت)
      return [...rows, { product, quantity: 1 }];
    });
  }

  function qty(id: string, amount: number) {
    setCart((rows) =>
      rows.map((row) =>
        row.product.variant_id === id
          ? { ...row, quantity: Math.max(1, Math.min(row.quantity + amount, row.product.quantity ?? 0)) }
          : row,
      ),
    );
  }

  /** انتخاب مشتری با یک کلیک؛ همان لحظه در پنل فاکتور مشخص می‌شود. */
  function chooseCustomer(customer: Customer | null) {
    setSelectedCustomer(customer);
    setCustomerId(customer ? String(customer.id) : "");
    setPaid("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const soldAt = jalaaliToTehranDate(soldAtJalali);
    if (!soldAt) { setError("تاریخ و ساعت فاکتور را کامل و درست وارد کنید (مثال: ۱۴۰۵/۰۹/۲۵ - ۱۴:۳۰)."); return; }
    if (soldAt.getTime() > Date.now() + 60 * 60 * 1000) { setError("تاریخ و ساعت فاکتور نمی‌تواند بیش از یک ساعت در آینده باشد."); return; }
    if (soldAt.getTime() < Date.parse("2000-01-01T00:00:00Z")) { setError("تاریخ فاکتور معتبر نیست."); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((l) => ({ variantId: l.product.variant_id, quantity: l.quantity })),
          discountPercent: Number(discountPercent || 0),
          soldAt: soldAt.toISOString(),
          customerId: customerId || null,
          paidAmount: customerId ? Number(paid === "" ? total : paid) : undefined,
          requestId: requestIdRef.current,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success || !d.invoice) throw new Error(d.message || "ثبت فاکتور ناموفق بود.");
      setInvoice(d.invoice);
      setCart([]);
      setDiscountPercent("0");
      setSoldAtJalali(tehranNowJalali());
      setCustomerId("");
      setSelectedCustomer(null);
      setPaid("");
      requestIdRef.current = newRequestId();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت فاکتور ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    const r = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), variantLabel: form.get("variantLabel"), saleUnit: form.get("saleUnit"), salePrice: Number(form.get("salePrice")), stock: 0 }),
    });
    const d = await r.json();
    if (!r.ok) {
      setError(d.message);
      return;
    }
    setAddOpen(false);
    await load();
  }

  return <main className="app-shell" dir="rtl">
    <aside className="sidebar"><Link className="brand" href="/admin"><span className="brand-mark">ف</span><span><strong><StoreName /></strong><small>مدیریت فروشگاه</small></span></Link><div className="menu-caption">فروش</div><nav className="side-menu"><Link className="menu-item" href="/admin">⌂ <span>داشبورد</span></Link><Link className="menu-item active" href="/admin/sales">＋ <span>فاکتور جدید</span></Link></nav></aside>
    <section className="main-panel">
      <header className="topbar"><div><div className="breadcrumb">فروشگاه / فروش</div><h1>صدور فاکتور فروش</h1></div><Link className="text-link" href="/admin">بازگشت به داشبورد ←</Link></header>
      <div className="sales-workspace">
        <section className="sales-customers" aria-label="انتخاب مشتری">
          <div className="sales-panel-head">
            <div><h2>مشتری فاکتور</h2><p>روی کادر بزن، جست‌وجو کن و مشتری را انتخاب کن.</p></div>
            <span className="panel-count">{fa(customers.length)} مشتری</span>
          </div>
          <SearchableSelect
            idPrefix="customer"
            label="انتخاب مشتری"
            options={customerOptions}
            onSelect={(id) => chooseCustomer(id === "walk-in" ? null : customers.find((customer) => String(customer.id) === id) ?? null)}
            onSearchChange={handleCustomerSearch}
            valueLabel={selectedCustomer ? `${selectedCustomer.name}${selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}` : "مشتری گذری (فروش نقدی)"}
            searchPlaceholder="جست‌وجوی نام یا شماره موبایل…"
            emptyText="مشتری‌ای با این جست‌وجو پیدا نشد."
            hint="افزودن مشتری جدید از بخش «مشتریان» انجام می‌شود."
          />
          <div className="customer-summary">
            <div>
              <span className="invoice-customer-label">مشتری انتخاب‌شده</span>
              <strong>{selectedCustomer ? selectedCustomer.name : "مشتری گذری"}</strong>
            </div>
            <small dir="ltr">{selectedCustomer ? selectedCustomer.phone || "بدون شماره تماس" : "فروش نقدی"}</small>
            {selectedCustomer && <small>مانده حساب: {money(selectedCustomer.balance)}</small>}
          </div>
        </section>

        <form className="sales-invoice" onSubmit={submit}>
          <div className="sales-panel-head">
            <div><h2>فاکتور فروش</h2><p>کالا، تعداد، تخفیف و تاریخ فاکتور</p></div>
            <button type="button" className="secondary-button" onClick={() => setAddOpen(true)}>＋ کالای جدید</button>
          </div>
          <div className="invoice-toolbar">
            <SearchableSelect
              idPrefix="product"
              label="افزودن کالا به فاکتور"
              options={productOptions}
              onSelect={(id) => { const product = products.find((item) => item.variant_id === id); if (product) add(product); }}
              valueLabel={cart.length ? `${fa(cart.length)} قلم در فاکتور · برای افزودن کالای بعدی کلیک کن` : "انتخاب کالا از فهرست…"}
              searchPlaceholder="جست‌وجو در نام یا کد کالا…"
              emptyText="کالایی با این نام یا کد پیدا نشد."
              hint={<>{fa(availableProductsCount)} کالای موجود · جست‌وجو هم‌زمان در نام و کد کالا انجام می‌شود.</>}
            />
          </div>
          <div className="sales-scroll invoice-body">
            <div className="invoice-customer">
              <div><span className="invoice-customer-label">مشتری فاکتور</span><strong>{selectedCustomer ? selectedCustomer.name : "مشتری گذری"}</strong></div>
              <small dir="ltr">{selectedCustomer ? selectedCustomer.phone || "بدون شماره تماس" : "فروش نقدی"}</small>
            </div>
            <JalaliDateTimePicker label="تاریخ و ساعت فاکتور" value={soldAtJalali} onChange={setSoldAtJalali} hint="تاریخ شمسی است و زمان بر اساس منطقهٔ زمانی تهران (‎+۰۳:۳۰) ثبت می‌شود؛ انتخاب روزهای گذشته هم مجاز است."/>
            <div className="section-heading"><div><h2>اقلام فاکتور</h2><p>{fa(cart.length)} قلم</p></div></div>
          {cart.length === 0 ? <div className="cart-empty">برای شروع، از فهرست کالا یک مورد انتخاب کنید.</div> : <div className="table-wrap"><table><thead><tr><th>کد و نام کالا</th><th>تعداد</th><th>قیمت اولیهٔ واحد</th>{appliedDiscount > 0 && <><th>قیمت نهاییٔ واحد</th><th>تخفیف قلم</th></>}<th>مبلغ نهایی</th><th/></tr></thead><tbody>{pricedCart.map(({ line, unitPrice, discountedUnitPrice, lineDiscount, lineTotal }) => <tr key={line.product.variant_id}><td>{line.product.product_code || "—"} · {line.product.product_name || "—"}<small style={{ display: "block" }}>{line.product.variant_label || "—"} · {line.product.sale_unit || "—"}</small></td><td><div className="quantity-controls"><button type="button" onClick={() => qty(line.product.variant_id, -1)}>−</button><span>{fa(line.quantity)}</span><button type="button" onClick={() => qty(line.product.variant_id, 1)}>＋</button></div></td><td>{money(unitPrice)}</td>{appliedDiscount > 0 && <><td>{money(discountedUnitPrice)}</td><td>{money(lineDiscount)}</td></>}<td>{money(lineTotal)}</td><td><button type="button" className="text-button" onClick={() => setCart((current) => current.filter((item) => item.product.variant_id !== line.product.variant_id))}>حذف</button></td></tr>)}</tbody></table></div>}
          <label className="form-label">تخفیف کل فاکتور (درصد)<input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} /></label>
          {customerId && <label className="form-label">مبلغ پرداخت‌شده (تومان)<input type="number" min="0" max={total} value={paid === "" ? String(total) : paid} onChange={(e) => setPaid(e.target.value)} /></label>}
          {error && <div className="notice error-notice">{error}</div>}
          </div>
          <div className="sales-footer">
          <div className="totals"><div><span>جمع جزء</span><strong>{money(subtotal)}</strong></div>{appliedDiscount > 0 && <div><span>تخفیف ({fa(Math.max(0, Math.min(100, parsedDiscountPercent)))}٪)</span><strong>{money(appliedDiscount)}</strong></div>}<div className="grand-total"><span>مبلغ نهایی</span><strong>{money(total)}</strong></div>{customerId && <div><span>مانده بدهی این فاکتور</span><strong>{money(Math.max(0, total - Number(paid === "" ? total : paid || 0)))}</strong></div>}</div>
            <button className="primary-button full-button" disabled={busy || cart.length === 0}>{busy ? "در حال ثبت…" : "ثبت و صدور فاکتور"}</button>
          </div>
        </form>
      </div>
    </section>
    {addOpen && <div className="modal-backdrop"><form className="modal-card" onSubmit={createProduct}><button type="button" className="modal-close" onClick={() => setAddOpen(false)}>×</button><h2>افزودن کالای جدید</h2><p className="muted">می‌توانید کالا را معرفی کنید. موجودی اولیه با صفر ثبت می‌شود و فقط مدیر می‌تواند موجودی و بهای خرید را تکمیل کند.</p><label>نام کالا<input name="name" required maxLength={150}/></label><div className="form-grid"><label>مشخصات واریانت (اختیاری)<input name="variantLabel" maxLength={80}/></label><label>واحد فروش<input name="saleUnit" defaultValue="عدد" required maxLength={50}/></label><label>قیمت فروش (تومان)<input name="salePrice" type="number" min="0" required/></label></div>{error && <div className="notice error-notice">{error}</div>}<button className="primary-button full-button">ثبت کالا</button></form></div>}
    {invoice && <div className="modal-backdrop"><div className="modal-card invoice-card" id="print-invoice"><header className="invoice-store-header"><h1>{store.storeName}</h1>{store.phone && <p>تلفن: {store.phone}</p>}{store.address && <p>{store.address}</p>}</header><div className="notice success-notice">فاکتور با موفقیت در سیستم ثبت شد.</div><h2>فاکتور فروش</h2><p>شماره فاکتور: <strong>{invoice.invoiceNumber}</strong></p><p>مشتری: <strong>{invoice.customerName || "مشتری گذری"}</strong></p><p>تاریخ و ساعت فاکتور: <strong>{new Date(invoice.soldAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</strong></p><div className="invoice-lines">{invoice.items.map((item, i) => <div key={i}><span>{item.name}{item.unit ? ` (${item.unit})` : ""} × {fa(item.quantity)}<br/>قیمت اولیهٔ واحد: {money(item.unitPrice)}{invoice.discount > 0 && <><br/>قیمت نهاییٔ واحد: {money(item.discountedUnitPrice)}</>}</span><strong>{money(item.lineTotal)}</strong></div>)}</div><p>جمع جزء: <strong>{money(invoice.subtotal)}</strong></p>{invoice.discount > 0 && <p>تخفیف ({fa(invoice.discountPercent)}٪): <strong>{money(invoice.discount)}</strong></p>}<h3>مبلغ نهایی: {money(invoice.total)}</h3><p>مبلغ پرداخت‌شده: <strong>{money(invoice.paid)}</strong></p><p>مانده بدهی: <strong>{money(invoice.remaining)}</strong></p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => window.print()}>چاپ فاکتور</button><button type="button" className="primary-button" onClick={() => setInvoice(null)}>ثبت فاکتور جدید</button><button type="button" className="text-button" onClick={() => setInvoice(null)}>بستن</button></div></div></div>}
  </main>;
}
