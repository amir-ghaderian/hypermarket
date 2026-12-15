import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

function tehranDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function startOfDay(day: string) { return new Date(`${day}T00:00:00+03:30`).toISOString(); }

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  if (user.role !== "seller") return NextResponse.json({ message: "این گزارش ویژهٔ حساب فروشنده است." }, { status: 403 });
  try {
    const db = supabaseAdmin();
    const date = tehranDate(new Date());
    const from = startOfDay(date);
    const to = startOfDay(new Date(Date.parse(`${date}T00:00:00+03:30`) + 86400000).toISOString().slice(0, 10));
    const { data, error } = await db.from("sales").select("id,invoice_number,total_amount,discount,sold_at,customer_id").eq("created_by", user.id).is("voided_at", null).gte("sold_at", from).lt("sold_at", to).order("sold_at", { ascending: false });
    if (error) throw error;
    const rows = data ?? [];
    const customerIds = [...new Set(rows.map((row) => row.customer_id).filter(Boolean))];
    const { data: customers, error: customerError } = customerIds.length ? await db.from("customers").select("id,name").in("id", customerIds) : { data: [], error: null };
    if (customerError) throw customerError;
    const names = new Map((customers ?? []).map((row) => [Number(row.id), row.name]));
    const invoices = rows.map((row) => ({ id: Number(row.id), invoice_number: row.invoice_number, total_amount: Number(row.total_amount), discount: Number(row.discount), sold_at: row.sold_at, customer_name: row.customer_id ? names.get(Number(row.customer_id)) ?? null : null }));
    return NextResponse.json({ success: true, date, summary: { invoice_count: invoices.length, sales_total: invoices.reduce((sum, invoice) => sum + invoice.total_amount, 0), discounts: invoices.reduce((sum, invoice) => sum + invoice.discount, 0) }, invoices });
  } catch (error) {
    console.error("Seller daily report failed:", error);
    return NextResponse.json({ message: "گزارش روزانه دریافت نشد." }, { status: 500 });
  }
}
