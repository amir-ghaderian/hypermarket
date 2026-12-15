import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: Request) {
  if (!(await currentUser())) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  const db = supabaseAdmin();
  const saleId = new URL(request.url).searchParams.get("saleId");
  if (!saleId) {
    const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const { data, error } = await db.from("sales").select("id, invoice_number, customer_id, total_amount, sold_at").ilike("invoice_number", `%${q}%`).order("id", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ message: "دریافت فاکتورها ناموفق بود." }, { status: 500 });
    return NextResponse.json({ sales: data ?? [] });
  }
  const id = Number(saleId);
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ message: "شناسه فاکتور معتبر نیست." }, { status: 400 });
  const [sale, items, returns] = await Promise.all([
    db.from("sales").select("id, invoice_number, customer_id, total_amount, sold_at").eq("id", id).maybeSingle(),
    db.from("sale_items").select("id, variant_id, quantity, unit_price").eq("sale_id", id),
    db.from("sales_returns").select("id, return_number, total_amount, returned_at").eq("sale_id", id).order("id", { ascending: false }),
  ]);
  if (sale.error || items.error || returns.error) return NextResponse.json({ message: "دریافت جزئیات فاکتور ناموفق بود." }, { status: 500 });
  if (!sale.data) return NextResponse.json({ message: "فاکتور پیدا نشد." }, { status: 404 });
  const customer = await db.from("customers").select("name").eq("id", sale.data.customer_id).maybeSingle();
  if (customer.error) return NextResponse.json({ message: "دریافت جزئیات فاکتور ناموفق بود." }, { status: 500 });
  const itemIds = (items.data ?? []).map((item) => item.id);
  const { data: returnedItems, error: returnItemsError } = itemIds.length
    ? await db.from("sales_return_items").select("sale_item_id, quantity").in("sale_item_id", itemIds)
    : { data: [], error: null };
  if (returnItemsError) return NextResponse.json({ message: "دریافت مقادیر برگشتی ناموفق بود." }, { status: 500 });
  const returnedBySaleItem = new Map<number, number>();
  for (const row of returnedItems ?? []) returnedBySaleItem.set(Number(row.sale_item_id), (returnedBySaleItem.get(Number(row.sale_item_id)) ?? 0) + Number(row.quantity));
  const variantIds = [...new Set((items.data ?? []).map((item) => item.variant_id))];
  const { data: variants, error: variantsError } = variantIds.length
    ? await db.from("product_variants").select("id, product_id, variant_label, sale_unit").in("id", variantIds)
    : { data: [], error: null };
  if (variantsError) return NextResponse.json({ message: "دریافت مشخصات کالا ناموفق بود." }, { status: 500 });
  const productIds = [...new Set((variants ?? []).map((variant) => variant.product_id))];
  const { data: products, error: productsError } = productIds.length
    ? await db.from("products").select("id, name, product_code").in("id", productIds)
    : { data: [], error: null };
  if (productsError) return NextResponse.json({ message: "دریافت نام کالا ناموفق بود." }, { status: 500 });
  const productById = new Map((products ?? []).map((product) => [product.id, product]));
  const variantById = new Map((variants ?? []).map((variant) => [variant.id, variant]));
  return NextResponse.json({ sale: sale.data, customerName: customer.data?.name ?? null, items: (items.data ?? []).map((item) => { const variant = variantById.get(item.variant_id); const product = variant ? productById.get(variant.product_id) : null; return { ...item, product_name: product?.name ?? null, product_code: product?.product_code ?? null, variant_label: variant?.variant_label ?? null, sale_unit: variant?.sale_unit ?? null, returned_quantity: returnedBySaleItem.get(Number(item.id)) ?? 0 }; }), returns: returns.data ?? [] });
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  try {
    const body = await request.json();
    const saleId = Number(body.saleId);
    if (!Number.isSafeInteger(saleId) || saleId < 1 || !Array.isArray(body.items) || !body.items.length || body.items.length > 100) return NextResponse.json({ message: "اطلاعات برگشت معتبر نیست." }, { status: 400 });
    const items = body.items.map((row: { saleItemId: number; quantity: number }) => ({ sale_item_id: Number(row.saleItemId), quantity: Number(row.quantity) }));
    if (items.some((row: { sale_item_id: number; quantity: number }) => !Number.isSafeInteger(row.sale_item_id) || row.sale_item_id < 1 || !Number.isSafeInteger(row.quantity) || row.quantity < 1)) return NextResponse.json({ message: "تعداد برگشتی معتبر نیست." }, { status: 400 });
    const number = typeof body.returnNumber === "string" && /^RET-[a-zA-Z0-9-]{8,80}$/.test(body.returnNumber) ? body.returnNumber : `RET-${crypto.randomUUID()}`;
    const { error } = await supabaseAdmin().rpc("record_sales_return", { p_return_number: number, p_sale_id: saleId, p_created_by: user.id > 0 ? user.id : null, p_notes: String(body.notes ?? "").slice(0, 1000) || null, p_items: items });
    if (error) return NextResponse.json({ message: "ثبت برگشت انجام نشد؛ تعداد مجاز را بررسی کنید." }, { status: 409 });
    return NextResponse.json({ success: true, returnNumber: number }, { status: 201 });
  } catch { return NextResponse.json({ message: "اطلاعات برگشت معتبر نیست." }, { status: 400 }); }
}
