import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  UUID_RE,
  belowCostMessage,
  canSeePurchaseCost,
  isBelowPurchaseCost,
  loadSaleVariants,
  parseSaleItems,
} from "@/lib/sale-pricing";

type SaleLine = { variantId: string; quantity: number; unitPrice?: number | null };

/**
 * دریافت فهرست فاکتورها — دادهٔ واقعی Supabase (sales + sale_items + users + customers).
 * تاریخ‌ها بر اساس ستون sold_at (timestamptz) فیلتر می‌شوند.
 */
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });

  try {
    const url = new URL(request.url);
    const id = Number(url.searchParams.get("id"));
    const supabase = supabaseAdmin();
    if (Number.isSafeInteger(id) && id > 0) {
      let saleQuery = supabase.from("sales").select("*").eq("id", id);
      if (user.role !== "admin") saleQuery = saleQuery.eq("created_by", user.id);
      const { data: sale, error: saleError } = await saleQuery.maybeSingle();
      if (saleError) throw saleError;
      if (!sale) return NextResponse.json({ message: "فاکتور پیدا نشد." }, { status: 404 });
      const [{ data: items, error: itemsError }, { data: customer, error: customerError }, { data: seller, error: sellerError }] = await Promise.all([
        supabase.from("sale_items").select("id, variant_id, quantity, unit_price").eq("sale_id", id),
        sale.customer_id ? supabase.from("customers").select("id, name, phone").eq("id", sale.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        sale.created_by ? supabase.from("users").select("id, display_name").eq("id", sale.created_by).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (itemsError || customerError || sellerError) throw itemsError ?? customerError ?? sellerError;
      const variantIds = [...new Set((items ?? []).map((item) => item.variant_id))];
      const { data: variants, error: variantsError } = variantIds.length ? await supabase.from("product_variants").select("id, product_id, variant_code, variant_label, sale_unit").in("id", variantIds) : { data: [], error: null };
      if (variantsError) throw variantsError;
      const productIds = [...new Set((variants ?? []).map((variant) => variant.product_id))];
      const { data: products, error: productsError } = productIds.length ? await supabase.from("products").select("id, name, product_code").in("id", productIds) : { data: [], error: null };
      if (productsError) throw productsError;
      const variantMap = new Map((variants ?? []).map((row) => [row.id, row]));
      const productMap = new Map((products ?? []).map((row) => [row.id, row]));
      return NextResponse.json({ success: true, invoice: { ...sale, customer_name: customer?.name ?? null, customer_phone: customer?.phone ?? null, seller_name: seller?.display_name ?? null, items: (items ?? []).map((item) => { const variant = variantMap.get(item.variant_id); const product = variant ? productMap.get(variant.product_id) : null; return { ...item, product_name: product?.name ?? variant?.variant_code ?? "کالای نامشخص", product_code: product?.product_code ?? variant?.variant_code ?? "", variant_label: variant?.variant_label ?? "", sale_unit: variant?.sale_unit ?? "" }; }) } });
    }
    if (user.role !== "admin") return NextResponse.json({ message: "فقط مدیر اجازهٔ مشاهدهٔ فهرست فاکتورها را دارد." }, { status: 403 });
    const from = url.searchParams.get("from") || "1970-01-01";
    const to = url.searchParams.get("to") || "2999-12-31";
    const start = new Date(`${from}T00:00:00+03:30`).toISOString();
    const end = new Date(Date.parse(`${to}T00:00:00+03:30`) + 86400000).toISOString();

    const { data: sales, error } = await supabase
      .from("sales")
      .select("id, invoice_number, total_amount, discount, notes, sold_at, created_by, customer_id, paid_amount, voided_at")
      .gte("sold_at", start)
      .lt("sold_at", end)
      .is("voided_at", null)
      .order("id", { ascending: false })
      .limit(200);
    if (error) throw error;

    const rows = sales ?? [];
    const userIds = [...new Set(rows.map((r) => Number(r.created_by)).filter((n) => Number.isFinite(n) && n > 0))];
    const customerIds = [...new Set(rows.map((r) => Number(r.customer_id)).filter((n) => Number.isFinite(n) && n > 0))];
    const saleIds = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0);

    const userNameById = new Map<number, string>();
    if (userIds.length) {
      const { data, error: usersError } = await supabase.from("users").select("id, display_name").in("id", userIds);
      if (usersError) throw usersError;
      for (const row of data ?? []) userNameById.set(Number(row.id), row.display_name);
    }

    const customerNameById = new Map<number, string>();
    if (customerIds.length) {
      const { data, error: customersError } = await supabase.from("customers").select("id, name").in("id", customerIds);
      if (customersError) throw customersError;
      for (const row of data ?? []) customerNameById.set(Number(row.id), row.name);
    }

    const lineCount = new Map<number, number>();
    if (saleIds.length) {
      const { data, error: itemsError } = await supabase.from("sale_items").select("sale_id").in("sale_id", saleIds);
      if (itemsError) throw itemsError;
      for (const row of data ?? []) {
        const key = Number(row.sale_id);
        lineCount.set(key, (lineCount.get(key) ?? 0) + 1);
      }
    }

    const invoices = rows.map((row) => ({
      id: Number(row.id),
      invoice_number: row.invoice_number,
      total_amount: Number(row.total_amount ?? 0),
      discount: Number(row.discount ?? 0),
      notes: row.notes,
      sold_at: row.sold_at,
      seller_name: row.created_by ? (userNameById.get(Number(row.created_by)) ?? null) : null,
      customer_name: row.customer_id ? (customerNameById.get(Number(row.customer_id)) ?? null) : null,
      paid_amount: Number(row.paid_amount ?? 0),
      voided_at: row.voided_at,
      line_count: lineCount.get(Number(row.id)) ?? 0,
    }));

    return NextResponse.json({ success: true, invoices });
  } catch (error) {
    console.error("Invoices fetch from Supabase failed:", error);
    return NextResponse.json({ message: "دریافت فاکتورها ناموفق بود." }, { status: 500 });
  }
}

async function manageInvoice(request: Request, action: "edit" | "void") {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ message: "فقط مدیر اجازهٔ مدیریت فاکتورها را دارد." }, { status: 403 });
  try {
    const body = await request.json();
    const saleId = Number(body.saleId);
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    if (!Number.isSafeInteger(saleId) || saleId < 1 || !UUID_RE.test(requestId)) return NextResponse.json({ message: "شناسهٔ فاکتور یا درخواست معتبر نیست." }, { status: 400 });
    const supabase = supabaseAdmin();
    let items: { variant_id: string; quantity: number; unit_price: number; unit_cost: number }[] = [];
    let customerId: number | null = null;
    let discount = 0;
    let paidAmount = 0;
    if (action === "edit") {
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) return NextResponse.json({ message: "اقلام فاکتور معتبر نیست." }, { status: 400 });
      // تخفیف فاکتور همانند ثبت، مستقل و بر مبنای درصد است.
      const discountPercent = body.discountPercent === undefined || body.discountPercent === null || body.discountPercent === "" ? 0 : Number(body.discountPercent);
      if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) return NextResponse.json({ message: "درصد تخفیف باید عددی بین ۰ و ۱۰۰ باشد." }, { status: 400 });
      paidAmount = Number(body.paidAmount);
      if (!Number.isSafeInteger(paidAmount) || paidAmount < 0) return NextResponse.json({ message: "مبلغ پرداختی معتبر نیست." }, { status: 400 });
      if (body.customerId !== null && body.customerId !== "") {
        customerId = Number(body.customerId);
        if (!Number.isSafeInteger(customerId) || customerId < 1) return NextResponse.json({ message: "مشتری معتبر نیست." }, { status: 400 });
      }
      const { data: oldItems, error: oldItemsError } = await supabase.from("sale_items").select("variant_id,unit_cost").eq("sale_id", saleId);
      if (oldItemsError) throw oldItemsError;
      const oldCost = new Map((oldItems ?? []).map((row) => [row.variant_id, Number(row.unit_cost)]));
      const normalized = new Map<string, { quantity: number; unitPrice: number }>();
      for (const row of body.items) {
        const variantId = typeof row.variantId === "string" ? row.variantId.trim() : "";
        const quantity = Number(row.quantity);
        const unitPrice = Number(row.unitPrice);
        if (!UUID_RE.test(variantId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000 || !Number.isSafeInteger(unitPrice) || unitPrice < 0) return NextResponse.json({ message: "کالا، تعداد یا قیمت ثبت‌شده معتبر نیست." }, { status: 400 });
        const current = normalized.get(variantId) ?? { quantity: 0, unitPrice };
        if (current.unitPrice !== unitPrice) return NextResponse.json({ message: "قیمت یک کالای تکراری باید یکسان باشد." }, { status: 400 });
        current.quantity += quantity;
        normalized.set(variantId, current);
      }
      const ids = [...normalized.keys()];
      const { data: variants, error: variantsError } = await supabase.from("product_variants").select("id,purchase_price_toman").in("id", ids);
      if (variantsError) throw variantsError;
      const variantMap = new Map((variants ?? []).map((row) => [row.id, row]));
      if (variantMap.size !== ids.length) return NextResponse.json({ message: "یکی از کالاهای فاکتور پیدا نشد." }, { status: 400 });
      items = ids.map((variantId) => { const variant = variantMap.get(variantId)!; const item = normalized.get(variantId)!; return { variant_id: variantId, quantity: item.quantity, unit_price: item.unitPrice, unit_cost: oldCost.get(variantId) ?? Number(variant.purchase_price_toman ?? 0) }; });
      // تخفیف از جمع اقلام همان درخواست محاسبه می‌شود تا ویرایش فاکتور سود را اشتباه نسازد.
      // بهای تمام‌شدهٔ هر قلم از فاکتور قبلی (oldCost) یا از قیمت خرید کالا حفظ می‌شود.
      const editGross = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
      discount = Math.round(editGross * discountPercent / 100);
      if (discount > editGross) return NextResponse.json({ message: "مبلغ تخفیف از جمع فاکتور بیشتر است." }, { status: 400 });
      if (paidAmount > editGross - discount) return NextResponse.json({ message: "مبلغ پرداخت‌شده از مبلغ نهایی فاکتور بیشتر است." }, { status: 400 });
    }
    const { data, error } = await supabase.rpc("manage_sale", {
      p_sale_id: saleId, p_action: action, p_request_id: requestId,
      p_customer_id: customerId, p_discount: discount, p_paid_amount: paidAmount,
      p_items: items, p_actor_id: user.id > 0 ? user.id : null,
    });
    if (error) {
      const message = error.message ?? "";
      if (message.includes("SALE_HAS_RETURNS")) return NextResponse.json({ message: "این فاکتور برگشت از فروش دارد و قابل ویرایش یا ابطال نیست." }, { status: 409 });
      if (message.includes("INSUFFICIENT_STOCK")) return NextResponse.json({ message: "موجودی یکی از کالاها برای این ویرایش کافی نیست؛ هیچ تغییری اعمال نشد." }, { status: 409 });
      if (message.includes("SALE_NOT_FOUND")) return NextResponse.json({ message: "فاکتور پیدا نشد." }, { status: 404 });
      if (message.includes("SALE_VOIDED")) return NextResponse.json({ message: "فاکتور قبلاً ابطال شده است." }, { status: 409 });
      if (message.includes("BAD_") || message.includes("REQUEST_ID_REUSED")) return NextResponse.json({ message: "اطلاعات درخواست معتبر نیست." }, { status: 400 });
      throw error;
    }
    return NextResponse.json({ success: true, duplicate: Boolean(data?.duplicate) });
  } catch (error) {
    console.error("Invoice management failed:", error);
    return NextResponse.json({ message: "مدیریت فاکتور ناموفق بود." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  return manageInvoice(request, "edit");
}

export async function DELETE(request: Request) {
  return manageInvoice(request, "void");
}

/**
 * ثبت فاکتور فروش — دادهٔ واقعی Supabase.
 *
 * کالاها و قیمت‌ها از Supabase خوانده می‌شوند و ثبت نهایی با RPC اتمیک
 * `record_sale` انجام می‌شود: درج هدر `sales` + اقلام `sale_items` +
 * کاهش `inventory_balances` + درج `stock_movements` همه در یک تراکنش.
 * اگر موجودی هر قلم کافی نباشد، کل عملیات rollback می‌شود.
 *
 * IDEMPOTENCY: کلاینت یک `requestId` می‌فرستد و شمارهٔ فاکتور از آن ساخته می‌شود.
 * ارسال دوبارهٔ همان درخواست به خطای یکتایی می‌خورد و فاکتور دوباره ثبت/کسر نمی‌شود.
 *
 * قیمت فروش: هر قلم می‌تواند `unitPrice` دستی داشته باشد (برای فاکتور دست‌نویس یا
 * قیمت توافقی). قاعدهٔ کسب‌وکار اینجاست اعمال می‌شود: `unitPrice` هرگز نباید از
 * بهای خرید همان کالا (`product_variants.purchase_price_toman`) کمتر باشد؛ در
 * صورت نقض، درخواست با پیام فارسی رد می‌شود و چیزی ثبت نمی‌شود.
 */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });

  try {
    const body = await request.json();
    const items = body.items as SaleLine[];
    const discountPercent = body.discountPercent === undefined || body.discountPercent === null || body.discountPercent === "" ? 0 : Number(body.discountPercent);
    const requestedSoldAt = body.soldAt === undefined || body.soldAt === null || body.soldAt === "" ? new Date() : new Date(String(body.soldAt));

    if (
      !Array.isArray(items) ||
      items.length < 1 ||
      items.length > 100 ||
      !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100 ||
      !Number.isFinite(requestedSoldAt.getTime())
    ) {
      return NextResponse.json({ message: "اقلام فاکتور یا تخفیف معتبر نیست." }, { status: 400 });
    }

    // محدودیت زمانی منطقی: فاکتور روزهای گذشته مجاز است، ولی تاریخ گذشتهٔ نامعقول یا آیندهٔ دور پذیرفته نمی‌شود.
    if (
      !Number.isFinite(requestedSoldAt.getTime()) ||
      requestedSoldAt.getTime() < Date.parse("2000-01-01T00:00:00Z") ||
      requestedSoldAt.getTime() > Date.now() + 60 * 60 * 1000
    ) {
      return NextResponse.json({ message: "تاریخ و ساعت فاکتور باید بین سال ۲۰۰۰ میلادی و حداکثر یک ساعت آینده باشد." }, { status: 400 });
    }

    // ادغام بر اساس شناسهٔ واقعی واریانت (UUID) — قیمت فروش هر قلم اختیاری است
    // و در صورت نبودن، قیمت فروش ثبت‌شدهٔ همان کالا استفاده می‌شود.
    const parsedItems = parseSaleItems(items);
    if ("error" in parsedItems) {
      return NextResponse.json({ message: parsedItems.error }, { status: 400 });
    }

    const supabase = supabaseAdmin();

    // مشتری انتخاب‌شده باید در Supabase وجود داشته باشد (شناسهٔ واقعی)
    let customerId: number | null = null;
    let customerName: string | null = null;
    if (body.customerId !== undefined && body.customerId !== null && body.customerId !== "") {
      const candidate = Number(body.customerId);
      if (!Number.isSafeInteger(candidate) || candidate <= 0) {
        return NextResponse.json({ message: "مشتری انتخاب‌شده معتبر نیست." }, { status: 400 });
      }
      const { data: customer, error: customerError } = await supabase.from("customers").select("id, name").eq("id", candidate).maybeSingle();
      if (customerError) throw customerError;
      if (!customer) return NextResponse.json({ message: "مشتری انتخاب‌شده معتبر نیست." }, { status: 400 });
      customerId = Number(customer.id);
      customerName = customer.name;
    }

    const variantIds = parsedItems.items.map((item) => item.variantId);
    const canSeeCost = canSeePurchaseCost(user.role);

    const variantById = await loadSaleVariants(supabase, variantIds);

    const { data: balances, error: balancesError } = await supabase
      .from("inventory_balances")
      .select("variant_id, quantity")
      .in("variant_id", variantIds);
    if (balancesError) throw balancesError;

    const productIds = [...new Set([...variantById.values()].map((v) => v.product_id))];
    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, product_code, name")
      .in("id", productIds);
    if (productsError) throw productsError;

    const productById = new Map((products ?? []).map((p) => [p.id, p]));
    const balanceByVariant = new Map((balances ?? []).map((b) => [b.variant_id, b]));

    const rows: {
      variant_id: string;
      quantity: number;
      unit_price: number;
      unit_cost: number;
      name: string;
      product_code: string;
      variant_label: string;
      sale_unit: string;
    }[] = [];

    for (const item of parsedItems.items) {
      const variant = variantById.get(item.variantId);
      if (!variant) {
        return NextResponse.json({ message: "کالای انتخاب‌شده پیدا نشد." }, { status: 400 });
      }
      const product = productById.get(variant.product_id);
      const stock = Number(balanceByVariant.get(item.variantId)?.quantity ?? 0);
      const label = product?.name ?? variant.variant_code;
      if (stock < item.quantity) {
        return NextResponse.json(
          { message: `موجودی «${label}» کافی نیست (موجودی فعلی: ${stock}).` },
          { status: 409 },
        );
      }
      // قیمت فروش: مقدار دستیِ کاربر، وگرنه قیمت فروش ثبت‌شدهٔ کالا.
      const unitPrice = item.unitPrice ?? Number(variant.sale_price_toman ?? 0);
      // قاعدهٔ کسب‌وکار: قیمت فروش هرگز کمتر از بهای خرید همان کالا نیست.
      // این بررسی در سمت سرور انجام می‌شود و از رابط کاربری قابل دور زدن نیست.
      if (isBelowPurchaseCost(unitPrice, variant)) {
        return NextResponse.json(
          { message: belowCostMessage(label, unitPrice, variant, canSeeCost) },
          { status: 400 },
        );
      }
      rows.push({
        variant_id: item.variantId,
        quantity: item.quantity,
        unit_price: unitPrice,
        // بهای تمام‌شده همیشه از دیتابیس خوانده می‌شود؛ نه از درخواست کاربر.
        unit_cost: Number(variant.purchase_price_toman ?? 0),
        name: label,
        product_code: product?.product_code ?? variant.variant_code,
        variant_label: variant.variant_label ?? "",
        sale_unit: variant.sale_unit ?? "",
      });
    }

    const gross = rows.reduce((sum, row) => sum + row.unit_price * row.quantity, 0);
    const discount = Math.round(gross * discountPercent / 100);
    if (discount > gross) {
      return NextResponse.json({ message: "مبلغ تخفیف از مبلغ فاکتور بیشتر است." }, { status: 400 });
    }
    const total = gross - discount;

    const rawPaid = body.paidAmount;
    const paid =
      rawPaid === undefined || rawPaid === null || rawPaid === "" ? total : Number(rawPaid);
    if (!Number.isSafeInteger(paid) || paid < 0 || paid > total) {
      return NextResponse.json(
        { message: "مبلغ پرداخت‌شده باید عدد صحیح بین صفر و مبلغ فاکتور باشد." },
        { status: 400 },
      );
    }

    // شمارهٔ فاکتور قطعی و یکتا بر اساس requestId (برای جلوگیری از ثبت دوباره در ارسال مجدد)
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    const invoiceNumber = UUID_RE.test(requestId)
      ? `INV-${requestId}`
      : `INV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const { error: rpcError } = await supabase.rpc("record_sale", {
      p_invoice_number: invoiceNumber,
      p_channel: "in_store",
      p_discount: discount,
      p_notes: null,
      // شناسهٔ واقعی کاربر Supabase؛ در حالت مهمانِ localhost (بدون کاربر) صفر است و null فرستاده می‌شود.
      p_created_by: user.id > 0 ? user.id : null,
      p_customer_id: customerId, // شناسهٔ واقعی مشتری Supabase (یا null)
      p_paid_amount: paid,
      p_sold_at: requestedSoldAt.toISOString(),
      p_items: rows.map((row) => ({
        variant_id: row.variant_id,
        quantity: row.quantity,
        unit_price: row.unit_price,
        unit_cost: row.unit_cost,
      })),
    });

    const allocatedDiscounts = rows.map((row, index) => {
      const exact = gross > 0 ? (row.unit_price * row.quantity * discount) / gross : 0;
      const base = Math.floor(exact);
      return { index, amount: base, fraction: exact - base };
    });
    let remainingDiscount = discount - allocatedDiscounts.reduce((sum, row) => sum + row.amount, 0);
    for (const row of [...allocatedDiscounts].sort((a, b) => b.fraction - a.fraction)) {
      if (remainingDiscount <= 0) break;
      row.amount += 1;
      remainingDiscount -= 1;
    }
    const invoiceItems = rows.map((row, index) => {
      const lineDiscount = allocatedDiscounts.find((entry) => entry.index === index)?.amount ?? 0;
      const lineTotal = row.unit_price * row.quantity - lineDiscount;
      return {
        name: row.name,
        productCode: row.product_code,
        variantLabel: row.variant_label,
        unit: row.sale_unit,
        quantity: row.quantity,
        unitPrice: row.unit_price,
        discountedUnitPrice: row.quantity ? lineTotal / row.quantity : row.unit_price,
        lineDiscount,
        lineTotal,
      };
    });

    if (rpcError) {
      const message = rpcError.message ?? "";

      // ارسال مجدد همان درخواست: فاکتور قبلی یکتاست → همان را موفق برگردان (بدون کسر دوباره)
      if (rpcError.code === "23505") {
        const { data: existing, error: existingError } = await supabase.from("sales").select("id,total_amount,discount,paid_amount,customer_id,sold_at").eq("invoice_number", invoiceNumber).maybeSingle();
        if (existingError || !existing) throw existingError ?? new Error("Existing invoice not found");
        if (existing.customer_id) {
          const { data: existingCustomer, error: existingCustomerError } = await supabase.from("customers").select("name").eq("id", existing.customer_id).maybeSingle();
          if (existingCustomerError) throw existingCustomerError;
          customerName = existingCustomer?.name ?? null;
        }
        return NextResponse.json({
          success: true,
          duplicate: true,
          invoice: {
            id: Number(existing.id),
            invoiceNumber,
            subtotal: Number(existing.total_amount) + Number(existing.discount),
            total: Number(existing.total_amount),
            discount: Number(existing.discount),
            discountPercent: Number(existing.total_amount) + Number(existing.discount) > 0 ? Number((Number(existing.discount) / (Number(existing.total_amount) + Number(existing.discount)) * 100).toFixed(2)) : 0,
            paid: Number(existing.paid_amount),
            remaining: Number(existing.total_amount) - Number(existing.paid_amount),
            customerName: customerName ?? "مشتری گذری",
            soldAt: existing.sold_at,
            items: invoiceItems,
          },
        });
      }

      if (message.includes("INSUFFICIENT_STOCK")) {
        return NextResponse.json(
          { message: "موجودی یکی از اقلام کافی نیست؛ فاکتور ثبت نشد." },
          { status: 409 },
        );
      }
      if (message.includes("BAD_") || message.includes("INVALID_REASON") || message.includes("EMPTY_SALE")) {
        return NextResponse.json({ message: "اطلاعات فاکتور معتبر نیست." }, { status: 400 });
      }

      throw rpcError;
    }

    const { data: savedSale, error: savedSaleError } = await supabase.from("sales").select("id,total_amount,discount,paid_amount,sold_at").eq("invoice_number", invoiceNumber).single();
    if (savedSaleError) throw savedSaleError;
    return NextResponse.json(
      {
        success: true,
        invoice: {
          id: Number(savedSale.id),
          invoiceNumber,
          subtotal: gross,
          total: Number(savedSale.total_amount),
          discount: Number(savedSale.discount),
          discountPercent,
          paid: Number(savedSale.paid_amount),
          remaining: Number(savedSale.total_amount) - Number(savedSale.paid_amount),
          customerName: customerName ?? "مشتری گذری",
          soldAt: savedSale.sold_at,
          items: invoiceItems,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Sale recording failed:", error);
    return NextResponse.json(
      { message: "ثبت فاکتور انجام نشد." },
      { status: 500 },
    );
  }
}
