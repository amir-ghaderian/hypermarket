import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  if (!(await currentUser())) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  const db = supabaseAdmin();
  const [purchases, suppliers] = await Promise.all([
    db.from("purchases").select("id, invoice_number, supplier, supplier_id, total_amount, notes, purchased_at").order("id", { ascending: false }).limit(200),
    db.from("suppliers").select("id, name, phone").order("name", { ascending: true }).limit(500),
  ]);
  if (purchases.error || suppliers.error) return NextResponse.json({ message: "دریافت اطلاعات خرید ناموفق بود." }, { status: 500 });
  return NextResponse.json({ purchases: purchases.data ?? [], suppliers: suppliers.data ?? [] });
}

export async function PUT(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ message: "فقط مدیر مجاز است." }, { status: 403 });
  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim().slice(0, 150);
    if (name.length < 2) return NextResponse.json({ message: "نام تأمین‌کننده الزامی است." }, { status: 400 });
    const { data, error } = await supabaseAdmin().from("suppliers").insert({ name, phone: String(body.phone ?? "").trim().slice(0, 50) || null, notes: String(body.notes ?? "").trim().slice(0, 500) || null }).select("id,name,phone").single();
    if (error) throw error;
    return NextResponse.json({ supplier: data }, { status: 201 });
  } catch { return NextResponse.json({ message: "ثبت تأمین‌کننده انجام نشد." }, { status: 500 }); }
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ message: "فقط مدیر مجاز است." }, { status: 403 });
  try {
    const body = await request.json();
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) return NextResponse.json({ message: "اقلام خرید معتبر نیست." }, { status: 400 });
    const items = body.items.map((row: { variantId: string; quantity: number; unitPrice: number }) => ({ variant_id: row.variantId, quantity: Number(row.quantity), unit_price: Number(row.unitPrice) }));
    if (items.some((row: { variant_id: string; quantity: number; unit_price: number }) => !UUID.test(row.variant_id) || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || !Number.isSafeInteger(row.unit_price) || row.unit_price < 0)) return NextResponse.json({ message: "تعداد یا قیمت خرید معتبر نیست." }, { status: 400 });
    const supplierId = body.supplierId ? Number(body.supplierId) : null;
    if (supplierId !== null && (!Number.isSafeInteger(supplierId) || supplierId < 1)) return NextResponse.json({ message: "تأمین‌کننده معتبر نیست." }, { status: 400 });
    const invoice = typeof body.invoiceNumber === "string" && /^BUY-[a-zA-Z0-9-]{8,80}$/.test(body.invoiceNumber) ? body.invoiceNumber : `BUY-${crypto.randomUUID()}`;
    const { error } = await supabaseAdmin().rpc("record_purchase", { p_invoice_number: invoice, p_supplier_id: supplierId, p_supplier_name: String(body.supplierName ?? "").trim() || null, p_notes: String(body.notes ?? "").slice(0, 1000) || null, p_items: items });
    if (error) return NextResponse.json({ message: error.code === "23505" ? "شماره فاکتور تکراری است." : "ثبت خرید انجام نشد." }, { status: 409 });
    return NextResponse.json({ success: true, invoiceNumber: invoice }, { status: 201 });
  } catch { return NextResponse.json({ message: "اطلاعات خرید معتبر نیست." }, { status: 400 }); }
}
