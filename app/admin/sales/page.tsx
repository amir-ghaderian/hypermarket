"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StoreName from "@/components/store-name";
import JalaliDateTimePicker, { jalaaliToTehranDate, tehranNowJalali } from "@/components/jalali-datetime-picker";
import SearchableSelect from "@/components/searchable-select";
import ProductPicker from "@/components/sales/product-picker";
import InvoicePreview from "@/components/sales/invoice-preview";

// کالا و موجودی از Supabase (همان منبع صفحهٔ موجودی)
type Product = {
  variant_id: string;
  product_code: string | null;
  product_name: string | null;
  category: string | null;
  variant_label: string | null;
  sale_unit: string | null;
  sale_price: number | null;
  /** بهای خرید فقط برای مدیر برمی‌گردد (هم‌راستا با canSeePurchase). */
  purchase_price: number | null;
  quantity: number | null;
};
type CartLine = {
  product: Product;
  quantity: number;
  /** قیمت فروش همین قلم در فاکتور (قابل ویرایش دستی). */
  unitPrice: number;
  /** متن کادر قیمت؛ تا وقتی مقدار نامعتبر است، قیمت معتبر قبلی حفظ می‌شود. */
  priceInput: string;
  /** درصد تغییر قیمت نسبت به قیمت فروش کالا (می‌تواند منفی باشد). */
  percentInput: string;
  /** پیام خطای محلی همان قلم (قاعدهٔ «قیمت فروش کمتر از بهای خرید»). */
  error: string;
};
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

const money = (v: number) => `${new Intl.NumberFormat("fa-IR").format(Math.round(v))} تومان`;
const fa = (v: number) => new Intl.NumberFormat("fa-IR").format(v);
const faDigits = (value: string) => value.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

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
    part.base += 1;
    rest -= 1;
  }
  return parts.map((part) => part.base);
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
  /** آیا کاربر اجازهٔ دیدن بهای خرید را دارد؟ (مدیر: بله، فروشنده: خیر) */
  const [canSeeCost, setCanSeeCost] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountPercent, setDiscountPercent] = useState("0");
  // مقدار شمسی به قالب YYYY/MM/DD HH:mm؛ پیش‌فرض: تاریخ و ساعت فعلی تهران.
  const [soldAtJalali, setSoldAtJalali] = useState(() => tehranNowJalali());
  const [dateOpen, setDateOpen] = useState(false);
  const [error, setError] = useState("");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [highlight, setHighlight] = useState("");
  const [store, setStore] = useState<StoreInfo>({ storeName: "فروشگاه", phone: "", address: "" });
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerId, setCustomerId] = useState("");
  // مشتری انتخاب‌شده برای نمایش در فاکتور (شناسهٔ ارسالی به API همان customerId است).
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [paid, setPaid] = useState("");
  // خطاهای برگشتی از بررسی سرور (برای فروشنده که بهای خرید را نمی‌بیند).
  const [serverIssues, setServerIssues] = useState<Record<string, string>>({});
  // شناسهٔ یکتا برای هر تلاش ثبت؛ تا موفقیت ثابت می‌ماند تا ارسال مجدد فاکتور را دوباره ثبت نکند.
  const [requestId, setRequestId] = useState(() => newRequestId());
  // افزودن کالای جدید فقط از میان‌بر داشبورد (?new-product=1) باز می‌شود،
  // نه از صفحهٔ صدور فاکتور.
  const [addOpen, setAddOpen] = useState(false);
  const [productError, setProductError] = useState("");

  async function load() {
    const r = await fetch("/api/inventory", { cache: "no-store" });
    if (r.status === 401) {
      location.href = "/admin/login";
      return;
    }
    const d = await r.json();
    if (r.ok && d.success) {
      setProducts(d.items);
      setCanSeeCost(Boolean(d.canSeePurchase));
    } else setError(d.message);
  }

  useEffect(() => {
    void load();
    if (new URLSearchParams(window.location.search).get("new-product") === "1") setAddOpen(true);
    fetch("/api/store").then((response) => response.json()).then((data) => { if (data.store) setStore(data.store); }).catch(() => undefined);
    void loadCustomers("");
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

  /**
   * حداقل قیمت فروش مجاز هر کالا = بهای خرید ثبت‌شدهٔ همان کالا.
   * برای فروشنده این مقدار null است (بهای خرید محرمانه است) و بررسی نهایی
   * در سرور انجام می‌شود.
   */
  function floorOf(product: Product): number | null {
    if (!canSeeCost) return null;
    const cost = Number(product.purchase_price ?? 0);
    return Number.isFinite(cost) && cost > 0 ? Math.round(cost) : null;
  }
  function belowCostText(name: string, price: number, floor: number) {
    return `قیمت فروش «${name}» (${money(price)}) کمتر از بهای خرید (${money(floor)}) است و مجاز نیست.`;
  }
  const productName = (product: Product) => product.product_name || "کالای بدون نام";
  /** پیام خطای قاعدهٔ بهای خرید بر اساس قیمت معتبر فعلی همان قلم. */
  function errorFor(row: CartLine) {
    const floor = floorOf(row.product);
    return floor !== null && row.unitPrice < floor
      ? belowCostText(productName(row.product), row.unitPrice, floor)
      : "";
  }

  // گزینه‌های منوی انتخاب مشتری (مشتری گذری همیشه گزینهٔ اول است).
  // طبق درخواست، مانده حساب مشتری در صفحهٔ صدور فاکتور نمایش داده نمی‌شود و
  // اطلاعات کامل مشتری فقط در پیش‌نمایش فاکتور می‌آید.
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
          <span className="customer-card-main">
            <strong>{customer.name}</strong>
            <small dir="ltr">{customer.phone || "بدون شماره تماس"}</small>
          </span>
        ),
      })),
    ],
    [customers],
  );

  const availableProductsCount = products.filter((p) => (p.quantity ?? 0) >= 1).length;

  const subtotal = cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const appliedDiscount = Math.round(subtotal * parsedDiscount / 100);
  const total = Math.max(0, subtotal - appliedDiscount);
  const paidAmount = Number(paid === "" ? total : paid || 0);
  const remaining = Math.max(0, total - paidAmount);

  const priced = useMemo(() => {
    const grosses = cart.map((line) => line.unitPrice * line.quantity);
    const discounts = allocateLineDiscounts(grosses, appliedDiscount);
    return cart.map((line, index) => ({
      line,
      gross: grosses[index],
      lineDiscount: discounts[index] ?? 0,
      lineTotal: grosses[index] - (discounts[index] ?? 0),
    }));
  }, [cart, appliedDiscount]);

  const lineMessage = (line: CartLine) => line.error || serverIssues[line.product.variant_id] || "";
  const invalidLines = cart.filter((line) => lineMessage(line) !== "");

  /**
   * بررسی زندهٔ قیمت‌ها در سرور.
   * فروشنده بهای خرید را نمی‌بیند، پس تنها راه اطلاع فوری از نقض قاعده همین
   * مسیر است؛ پاسخ سرور هیچ عددی از بهای خرید را برنمی‌گرداند.
   */
  const priceKey = cart.map((line) => `${line.product.variant_id}:${line.unitPrice}`).join("|");
  const priceEntries = useMemo(
    () =>
      priceKey
        ? priceKey.split("|").map((entry) => {
            const separator = entry.lastIndexOf(":");
            return {
              variantId: entry.slice(0, separator),
              unitPrice: Number(entry.slice(separator + 1)),
            };
          })
        : [],
    [priceKey],
  );

  useEffect(() => {
    // وقتی فاکتور قلمی ندارد، بررسی‌ای لازم نیست (خطاها فقط برای اقلام موجود خوانده می‌شوند).
    if (!priceEntries.length) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/api/sales/price-check", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: priceEntries }),
          });
          const data = await response.json();
          if (!response.ok || !data.success) return;
          const next: Record<string, string> = {};
          for (const result of data.results ?? []) {
            if (!result.ok) next[result.variantId] = result.message;
          }
          setServerIssues(next);
        } catch {
          // خطای شبکه: بررسی نهایی هنگام ثبت فاکتور در سرور انجام می‌شود.
        }
      })();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [priceEntries]);

  function add(product: Product) {
    if (!product.variant_id) return;
    setCart((rows) => {
      const stock = Math.max(1, Number(product.quantity ?? 0));
      const existing = rows.find((item) => item.product.variant_id === product.variant_id);
      if (existing) {
        return rows.map((item) =>
          item.product.variant_id === product.variant_id
            ? { ...item, quantity: Math.min(item.quantity + 1, stock) }
            : item,
        );
      }
      // قیمت پیش‌فرض هر ردیف = قیمت فروش ثبت‌شدهٔ کالا؛ اگر از بهای خرید کمتر
      // باشد، همان‌جا خطا نشان داده می‌شود و ثبت فاکتور تا اصلاح آن ممکن نیست.
      const listPrice = Number(product.sale_price ?? 0);
      const floor = floorOf(product);
      return [
        ...rows,
        {
          product,
          quantity: 1,
          unitPrice: listPrice,
          priceInput: String(listPrice),
          percentInput: "",
          error: floor !== null && listPrice < floor ? belowCostText(productName(product), listPrice, floor) : "",
        },
      ];
    });
    setError("");
  }

  function changeQty(variantId: string, amount: number) {
    setCart((rows) =>
      rows.map((row) => {
        if (row.product.variant_id !== variantId) return row;
        const stock = Math.max(1, Number(row.product.quantity ?? 0));
        return { ...row, quantity: Math.max(1, Math.min(row.quantity + amount, stock)) };
      }),
    );
  }

  function setQuantity(variantId: string, raw: string) {
    const digits = raw.replace(/\D/g, "");
    if (digits === "") return;
    setCart((rows) =>
      rows.map((row) => {
        if (row.product.variant_id !== variantId) return row;
        const stock = Math.max(1, Number(row.product.quantity ?? 0));
        const value = Math.max(1, Math.min(Number(digits), stock));
        return { ...row, quantity: value };
      }),
    );
  }

  /** ویرایش دستی قیمت فروش؛ مقدار زیر بهای خرید رد می‌شود و قیمت قبلی می‌ماند. */
  function setPrice(variantId: string, raw: string) {
    const digits = raw.replace(/\D/g, "");
    setCart((rows) =>
      rows.map((row) => {
        if (row.product.variant_id !== variantId) return row;
        if (digits === "") return { ...row, priceInput: "", percentInput: "" };
        const value = Number(digits);
        const floor = floorOf(row.product);
        if (floor !== null && value < floor) {
          return { ...row, priceInput: digits, percentInput: "", error: belowCostText(productName(row.product), value, floor) };
        }
        return { ...row, priceInput: digits, unitPrice: value, percentInput: "", error: "" };
      }),
    );
  }

  /** با خروج از کادر قیمت، ورودی نامعتبر به آخرین قیمت معتبر برمی‌گردد. */
  function commitPrice(variantId: string) {
    setCart((rows) =>
      rows.map((row) =>
        row.product.variant_id === variantId
          ? { ...row, priceInput: String(row.unitPrice), error: errorFor(row) }
          : row,
      ),
    );
  }

  /** تغییر درصدی قیمت نسبت به قیمت فروش کالا؛ نتیجه زیر بهای خرید پذیرفته نمی‌شود. */
  function setPercent(variantId: string, raw: string) {
    const cleaned = raw.replace(/[^\d-]/g, "");
    setCart((rows) =>
      rows.map((row) => {
        if (row.product.variant_id !== variantId) return row;
        if (cleaned === "" || cleaned === "-") return { ...row, percentInput: cleaned, error: errorFor(row) };
        const percent = Number(cleaned);
        if (!Number.isFinite(percent)) return { ...row, percentInput: cleaned };
        const base = Number(row.product.sale_price ?? 0);
        const next = Math.max(0, Math.round(base * (1 + percent / 100)));
        const floor = floorOf(row.product);
        if (floor !== null && next < floor) {
          // تغییر درخواستی رد می‌شود و قیمت معتبر قبلی دست‌نخورده می‌ماند.
          return {
            ...row,
            percentInput: cleaned,
            error: `${belowCostText(productName(row.product), next, floor)} (قیمت قبلی حفظ شد)`,
          };
        }
        return { ...row, percentInput: cleaned, unitPrice: next, priceInput: String(next), error: errorFor({ ...row, unitPrice: next }) };
      }),
    );
  }

  /** اعمال سریع حداقل قیمت مجاز (فقط برای کاربرانی که بهای خرید را می‌بینند). */
  function setMinimumPrice(variantId: string) {
    setCart((rows) =>
      rows.map((row) => {
        if (row.product.variant_id !== variantId) return row;
        const floor = floorOf(row.product);
        if (floor === null) return row;
        return { ...row, unitPrice: floor, priceInput: String(floor), percentInput: "", error: "" };
      }),
    );
  }

  function removeLine(variantId: string) {
    setCart((rows) => rows.filter((row) => row.product.variant_id !== variantId));
  }

  /** انتخاب مشتری؛ همان لحظه وضعیت فاکتور به‌روز می‌شود. */
  function chooseCustomer(customer: Customer | null) {
    setSelectedCustomer(customer);
    setCustomerId(customer ? String(customer.id) : "");
    setPaid("");
  }

  /** اعتبارسنجی مشترک پیش از پیش‌نمایش و پیش از ثبت نهایی. */
  function validate(): Date | null {
    const soldAt = jalaaliToTehranDate(soldAtJalali);
    if (!soldAt) { setError("تاریخ و ساعت فاکتور را کامل و درست وارد کنید (مثال: ۱۴۰۵/۰۹/۲۵ - ۱۴:۳۰)."); return null; }
    if (soldAt.getTime() > Date.now() + 60 * 60 * 1000) { setError("تاریخ و ساعت فاکتور نمی‌تواند بیش از یک ساعت در آینده باشد."); return null; }
    if (soldAt.getTime() < Date.parse("2000-01-01T00:00:00Z")) { setError("تاریخ فاکتور معتبر نیست."); return null; }
    if (cart.length === 0) { setError("برای نمایش و ثبت فاکتور، حداقل یک کالا اضافه کنید."); return null; }
    if (invalidLines.length > 0) {
      setError(`قیمت فروش ${fa(invalidLines.length)} قلم کالا کمتر از بهای خرید آن است؛ ابتدا قیمت را اصلاح کنید.`);
      return null;
    }
    return soldAt;
  }

  function openPreview() {
    setError("");
    if (validate()) setPreviewOpen(true);
  }

  async function submit() {
    setError("");
    const soldAt = validate();
    if (!soldAt) return;
    setBusy(true);
    try {
      const r = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((line) => ({
            variantId: line.product.variant_id,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
          discountPercent: Number(discountPercent || 0),
          soldAt: soldAt.toISOString(),
          customerId: customerId || null,
          paidAmount: customerId ? Number(paid === "" ? total : paid) : undefined,
          requestId,
        }),
      });
      const d = await r.json();
      if (!r.ok || !d.success || !d.invoice) throw new Error(d.message || "ثبت فاکتور ناموفق بود.");
      setPreviewOpen(false);
      setInvoice(d.invoice);
      setCart([]);
      setDiscountPercent("0");
      setSoldAtJalali(tehranNowJalali());
      setCustomerId("");
      setSelectedCustomer(null);
      setPaid("");
      setServerIssues({});
      setRequestId(newRequestId());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت فاکتور ناموفق بود.");
    } finally {
      setBusy(false);
    }
  }

  // بازگشت از پیش‌نمایش: ردیف انتخاب‌شده در دید کاربر قرار می‌گیرد.
  useEffect(() => {
    if (!highlight) return;
    const element = document.getElementById(`inv-line-${highlight}`);
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    const timer = window.setTimeout(() => setHighlight(""), 2400);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  /**
   * معرفی کالای جدید از میان‌بر داشبورد (?new-product=1) — همان رفتار قبلی.
   * این فرم در صفحهٔ صدور فاکتور دکمه‌ای ندارد، چون صدور فاکتور فقط کالاهای
   * موجود انبار را انتخاب می‌کند.
   */
  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProductError("");
    const r = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: form.get("name"), variantLabel: form.get("variantLabel"), saleUnit: form.get("saleUnit"), salePrice: Number(form.get("salePrice")), stock: 0 }),
    });
    const d = await r.json();
    if (!r.ok) {
      setProductError(d.message);
      return;
    }
    setAddOpen(false);
    await load();
  }

  const previewLines = priced.map(({ line, lineDiscount, lineTotal }) => ({
    variantId: line.product.variant_id,
    name: productName(line.product),
    code: line.product.product_code || "—",
    variantLabel: line.product.variant_label || "",
    unit: line.product.sale_unit || "",
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    listPrice: Number(line.product.sale_price ?? 0),
    lineDiscount,
    lineTotal,
  }));

  return <main className="app-shell" dir="rtl">
    <aside className="sidebar"><Link className="brand" href="/admin"><span className="brand-mark">ف</span><span><strong><StoreName /></strong><small>مدیریت فروشگاه</small></span></Link><div className="menu-caption">فروش</div><nav className="side-menu"><Link className="menu-item" href="/admin">⌂ <span>داشبورد</span></Link><Link className="menu-item active" href="/admin/sales">＋ <span>فاکتور جدید</span></Link></nav></aside>
    <section className="main-panel">
      <header className="topbar"><div><div className="breadcrumb">فروشگاه / فروش</div><h1>فاکتور فروش</h1></div><Link className="text-link" href="/admin">بازگشت به داشبورد ←</Link></header>

      <div className="invoice-page">
        {/* هدر فاکتور: عنوان، زمان فاکتور و ویرایش سریع آن */}
        <section className="inv-card inv-head">
          <div className="inv-head-title">
            <span className="inv-head-label">فاکتور فروش</span>
            <strong>{store.storeName}</strong>
          </div>
          <div className="inv-head-time">
            <span className="inv-head-label">زمان فاکتور</span>
            <strong>{faDigits(soldAtJalali)}</strong>
            <button type="button" className="mini-button" aria-expanded={dateOpen} onClick={() => setDateOpen((current) => !current)}>
              ✎ {dateOpen ? "بستن" : "تغییر"}
            </button>
          </div>
        </section>
        {dateOpen && <section className="inv-card inv-date-panel">
          <JalaliDateTimePicker
            label="تاریخ و ساعت فاکتور"
            value={soldAtJalali}
            onChange={setSoldAtJalali}
            hint="تاریخ شمسی است و زمان بر اساس منطقهٔ زمانی تهران (‎+۰۳:۳۰) ثبت می‌شود؛ انتخاب روزهای گذشته هم مجاز است."
          />
        </section>}

        {/* انتخاب مشتری: فقط نام مشتری نمایش داده می‌شود؛ اطلاعات کامل در پیش‌نمایش است */}
        <section className="inv-card inv-customer" aria-label="انتخاب مشتری">
          <SearchableSelect
            idPrefix="customer"
            label="مشتری فاکتور"
            options={customerOptions}
            onSelect={(id) => chooseCustomer(id === "walk-in" ? null : customers.find((customer) => String(customer.id) === id) ?? null)}
            onSearchChange={handleCustomerSearch}
            valueLabel={selectedCustomer ? selectedCustomer.name : "مشتری گذری (فروش نقدی)"}
            searchPlaceholder="جست‌وجوی نام یا شماره موبایل…"
            emptyText="مشتری‌ای با این جست‌وجو پیدا نشد."
            hint="افزودن مشتری جدید از بخش «مشتریان» انجام می‌شود."
          />
        </section>

        {/* اقلام فاکتور: انتخاب کالا از انبار + فهرست قابل ویرایش */}
        <section className="inv-card inv-items" aria-label="اقلام فاکتور">
          <div className="inv-section-head">
            <h2>اقلام فاکتور</h2>
            <span className="panel-count">{fa(cart.length)} قلم</span>
          </div>
          <button type="button" className="inv-pick-button" onClick={() => setPickerOpen(true)}>
            <span className="inv-pick-title">＋ انتخاب کالا</span>
            <small>{fa(availableProductsCount)} کالای موجود · جست‌وجو در نام، کد و دستهٔ کالا</small>
          </button>

          {cart.length === 0 ? (
            <div className="cart-empty">هنوز کالایی به فاکتور اضافه نشده است. با دکمهٔ «انتخاب کالا» کالا را جست‌وجو و به فاکتور اضافه کنید.</div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>کالا</th>
                    <th>تعداد</th>
                    <th>قیمت فروش واحد (تومان)</th>
                    <th>تغییر قیمت (٪)</th>
                    <th>مبلغ قلم</th>
                    <th aria-label="حذف کالا" />
                  </tr>
                </thead>
                <tbody>
                  {priced.map(({ line, lineDiscount, lineTotal }) => {
                    const id = line.product.variant_id;
                    const stock = Math.max(1, Number(line.product.quantity ?? 0));
                    const floor = floorOf(line.product);
                    const message = lineMessage(line);
                    const name = productName(line.product);
                    return <tr key={id} id={`inv-line-${id}`} className={`inv-row${highlight === id ? " highlight" : ""}${message ? " invalid" : ""}`}>
                      <td data-label="کالا" className="inv-cell-name">
                        <strong>{name}</strong>
                        <small>{line.product.product_code || "—"}{line.product.variant_label ? ` · ${line.product.variant_label}` : ""}{line.product.sale_unit ? ` · ${line.product.sale_unit}` : ""}</small>
                      </td>
                      <td data-label="تعداد">
                        <div className="quantity-controls">
                          <button type="button" onClick={() => changeQty(id, -1)} disabled={line.quantity <= 1} aria-label={`کاهش تعداد ${name}`}>−</button>
                          <input className="inv-qty-input" type="number" inputMode="numeric" min={1} max={stock} value={line.quantity} onChange={(event) => setQuantity(id, event.target.value)} aria-label={`تعداد ${name}`} />
                          <button type="button" onClick={() => changeQty(id, 1)} disabled={line.quantity >= stock} aria-label={`افزایش تعداد ${name}`}>＋</button>
                        </div>
                        <small className="inv-hint">موجودی {fa(Number(line.product.quantity ?? 0))} {line.product.sale_unit || ""}</small>
                      </td>
                      <td data-label="قیمت فروش واحد (تومان)">
                        <input className="inv-price-input" type="number" inputMode="numeric" min={floor ?? 0} step={1000} value={line.priceInput} onChange={(event) => setPrice(id, event.target.value)} onBlur={() => commitPrice(id)} aria-label={`قیمت فروش واحد ${name}`} />
                        <small className="inv-hint">قیمت کالا: {money(Number(line.product.sale_price ?? 0))}{floor !== null ? ` · حداقل مجاز: ${money(floor)}` : ""}</small>
                        {message && <small className="inv-line-error" role="alert">{message}{floor !== null && <button type="button" className="mini-button" onClick={() => setMinimumPrice(id)}>ثبت حداقل مجاز</button>}</small>}
                      </td>
                      <td data-label="تغییر قیمت (٪)">
                        <input className="inv-percent-input" type="number" inputMode="numeric" value={line.percentInput} onChange={(event) => setPercent(id, event.target.value)} placeholder="۰" aria-label={`درصد تغییر قیمت ${name}`} />
                        <small className="inv-hint">قیمت پس از تغییر: {money(line.unitPrice)}</small>
                      </td>
                      <td data-label="مبلغ قلم" className="inv-cell-total">
                        <strong>{money(lineTotal)}</strong>
                        {lineDiscount > 0 && <small className="inv-hint">تخفیف قلم: {money(lineDiscount)}</small>}
                      </td>
                      <td className="inv-cell-remove">
                        <button type="button" className="mini-button danger" onClick={() => removeLine(id)} aria-label={`حذف ${name} از فاکتور`}>✕</button>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}

          {cart.length > 0 && (
            <button type="button" className="secondary-button inv-add-button" onClick={() => setPickerOpen(true)}>＋ افزودن کالا</button>
          )}
        </section>

        {/* جمع فاکتور و اقدام نهایی */}
        <section className="inv-card inv-summary" aria-label="جمع فاکتور">
          <div className="inv-section-head"><h2>جمع فاکتور</h2></div>
          <div className="inv-fields">
            <label className="form-label">تخفیف کل فاکتور (٪)<input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} /></label>
            {customerId && <label className="form-label">مبلغ پرداختی (تومان)<input type="number" min="0" max={total} value={paid === "" ? String(total) : paid} onChange={(e) => setPaid(e.target.value)} /></label>}
          </div>
          <div className="totals">
            <div><span>جمع جزء</span><strong>{money(subtotal)}</strong></div>
            {appliedDiscount > 0 && <div><span>تخفیف ({fa(parsedDiscount)}٪)</span><strong>{money(appliedDiscount)}</strong></div>}
            <div className="grand-total"><span>مبلغ نهایی</span><strong>{money(total)}</strong></div>
            {customerId && <div><span>مانده بدهی این فاکتور</span><strong>{money(remaining)}</strong></div>}
          </div>
          {invalidLines.length > 0 && <div className="notice error-notice">قیمت فروش {fa(invalidLines.length)} قلم کالا کمتر از بهای خرید آن است؛ تا اصلاح آن‌ها امکان نمایش و ثبت فاکتور وجود ندارد.</div>}
          {error && !previewOpen && <div className="notice error-notice">{error}</div>}
          <div className="inv-actions">
            <button type="button" className="primary-button full-button" onClick={openPreview} disabled={cart.length === 0 || invalidLines.length > 0}>نمایش فاکتور</button>
          </div>
        </section>
      </div>
    </section>

    {pickerOpen && <ProductPicker
      products={products}
      onSelect={add}
      onClose={() => setPickerOpen(false)}
      canSeeCost={canSeeCost}
    />}

    {previewOpen && <InvoicePreview
      store={store}
      customer={selectedCustomer ? { name: selectedCustomer.name, phone: selectedCustomer.phone, balance: selectedCustomer.balance } : null}
      customerOptions={customerOptions}
      onCustomerSelect={(id) => chooseCustomer(id === "walk-in" ? null : customers.find((customer) => String(customer.id) === id) ?? null)}
      onCustomerSearch={handleCustomerSearch}
      customerSelectLabel={selectedCustomer ? selectedCustomer.name : "مشتری گذری (فروش نقدی)"}
      soldAtJalali={soldAtJalali}
      onSoldAtChange={setSoldAtJalali}
      invoiceNumberPreview={`INV-${requestId}`}
      lines={previewLines}
      totals={{
        itemCount: cart.length,
        quantity: cart.reduce((sum, line) => sum + line.quantity, 0),
        subtotal,
        discount: appliedDiscount,
        discountPercent: parsedDiscount,
        total,
        paid: paidAmount,
        remaining,
      }}
      onEditLine={(variantId) => { setPreviewOpen(false); setHighlight(variantId); }}
      onBack={() => setPreviewOpen(false)}
      onIssue={() => { void submit(); }}
      busy={busy}
      error={error}
    />}

    {addOpen && <div className="modal-backdrop"><form className="modal-card" onSubmit={createProduct}><button type="button" className="modal-close" onClick={() => setAddOpen(false)}>×</button><h2>افزودن کالای جدید</h2><p className="muted">می‌توانید کالا را معرفی کنید. موجودی اولیه با صفر ثبت می‌شود و فقط مدیر می‌تواند موجودی و بهای خرید را تکمیل کند.</p><label>نام کالا<input name="name" required maxLength={150}/></label><div className="form-grid"><label>مشخصات واریانت (اختیاری)<input name="variantLabel" maxLength={80}/></label><label>واحد فروش<input name="saleUnit" defaultValue="عدد" required maxLength={50}/></label><label>قیمت فروش (تومان)<input name="salePrice" type="number" min="0" required/></label></div>{productError && <div className="notice error-notice">{productError}</div>}<button className="primary-button full-button">ثبت کالا</button></form></div>}

    {invoice && <div className="modal-backdrop"><div className="modal-card invoice-card print-area" id="print-invoice"><header className="invoice-store-header"><h1>{store.storeName}</h1>{store.phone && <p>تلفن: {store.phone}</p>}{store.address && <p>{store.address}</p>}</header><div className="notice success-notice">فاکتور با موفقیت در سیستم ثبت شد.</div><h2>فاکتور فروش</h2><p>شماره فاکتور: <strong>{invoice.invoiceNumber}</strong></p><p>مشتری: <strong>{invoice.customerName || "مشتری گذری"}</strong></p><p>تاریخ و ساعت فاکتور: <strong>{new Date(invoice.soldAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</strong></p><div className="invoice-lines">{invoice.items.map((item, i) => <div key={i}><span>{item.name}{item.unit ? ` (${item.unit})` : ""} × {fa(item.quantity)}<br/>قیمت اولیهٔ واحد: {money(item.unitPrice)}{invoice.discount > 0 && <><br/>قیمت نهاییٔ واحد: {money(item.discountedUnitPrice)}</>}</span><strong>{money(item.lineTotal)}</strong></div>)}</div><p>جمع جزء: <strong>{money(invoice.subtotal)}</strong></p>{invoice.discount > 0 && <p>تخفیف ({fa(invoice.discountPercent)}٪): <strong>{money(invoice.discount)}</strong></p>}<h3>مبلغ نهایی: {money(invoice.total)}</h3><p>مبلغ پرداخت‌شده: <strong>{money(invoice.paid)}</strong></p><p>مانده بدهی: <strong>{money(invoice.remaining)}</strong></p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => window.print()}>چاپ فاکتور</button><button type="button" className="primary-button" onClick={() => setInvoice(null)}>ثبت فاکتور جدید</button><button type="button" className="text-button" onClick={() => setInvoice(null)}>بستن</button></div></div></div>}
  </main>;
}
