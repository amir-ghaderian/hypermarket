import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

function tehranDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function tehranStart(date: string) { return new Date(`${date}T00:00:00+03:30`).toISOString(); }

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ message: "دسترسی گزارش فقط برای مدیر است." }, { status: 403 });
  try {
    const db = supabaseAdmin();
    const today = tehranDate(new Date());
    const todayStart = tehranStart(today);
    const tomorrowStart = tehranStart(new Date(Date.parse(`${today}T00:00:00+03:30`) + 86400000).toISOString().slice(0, 10));
    const [year, month] = today.slice(0, 7).split("-").map(Number);
    const firstReportMonth = new Date(Date.UTC(year, month - 1 - 5, 1)).toISOString().slice(0, 10);
    const rangeStart = tehranStart(firstReportMonth);
    const { data: sales, error } = await db.from("sales").select("id,invoice_number,total_amount,discount,paid_amount,sold_at,created_by,customer_id").is("voided_at", null).gte("sold_at", rangeStart).order("sold_at", { ascending: false }).limit(2000);
    if (error) throw error;
    const rows = sales ?? [];
    const ids = [...new Set(rows.map((row) => row.id))];
    const userIds = [...new Set(rows.map((row) => row.created_by).filter(Boolean))];
    const customerIds = [...new Set(rows.map((row) => row.customer_id).filter(Boolean))];
    const [itemResult, userResult, customerResult] = await Promise.all([
      ids.length ? db.from("sale_items").select("sale_id,quantity,unit_price,unit_cost").in("sale_id", ids) : Promise.resolve({ data: [], error: null }),
      userIds.length ? db.from("users").select("id,display_name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
      customerIds.length ? db.from("customers").select("id,name").in("id", customerIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (itemResult.error || userResult.error || customerResult.error) throw itemResult.error ?? userResult.error ?? customerResult.error;
    const users = new Map((userResult.data ?? []).map((row) => [Number(row.id), row.display_name]));
    const customers = new Map((customerResult.data ?? []).map((row) => [Number(row.id), row.name]));
    const profitBySale = new Map<number, number>();
    for (const item of itemResult.data ?? []) {
      const id = Number(item.sale_id);
      profitBySale.set(id, (profitBySale.get(id) ?? 0) + (Number(item.unit_price) - Number(item.unit_cost)) * Number(item.quantity));
    }
    const activeToday = rows.filter((row) => row.sold_at >= todayStart && row.sold_at < tomorrowStart);
    const invoicesToday = activeToday.map((row) => ({
      id: Number(row.id), invoice_number: row.invoice_number, total_amount: Number(row.total_amount), discount: Number(row.discount), sold_at: row.sold_at,
      profit: (profitBySale.get(Number(row.id)) ?? 0) - Number(row.discount ?? 0),
      seller_name: row.created_by ? users.get(Number(row.created_by)) ?? null : null,
      customer_name: row.customer_id ? customers.get(Number(row.customer_id)) ?? null : null,
    }));
    const monthlyMap = new Map<string, { month: string; invoices: number; total: number }>();
    for (const row of rows) {
      const month = tehranDate(new Date(row.sold_at)).slice(0, 7);
      const current = monthlyMap.get(month) ?? { month, invoices: 0, total: 0 };
      current.invoices += 1; current.total += Number(row.total_amount); monthlyMap.set(month, current);
    }
    return NextResponse.json({ success: true, summary: {
      invoice_count: activeToday.length,
      sales_total: activeToday.reduce((sum, row) => sum + Number(row.total_amount), 0),
      discounts: activeToday.reduce((sum, row) => sum + Number(row.discount), 0),
      gross_profit: invoicesToday.reduce((sum, row) => sum + row.profit, 0),
    }, today: invoicesToday, monthly: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)), recent: rows.slice(0, 8).map((row) => ({ invoice_number: row.invoice_number, total_amount: Number(row.total_amount), sold_at: row.sold_at, seller_name: row.created_by ? users.get(Number(row.created_by)) ?? null : null })) });
  } catch (error) {
    console.error("Reports fetch from Supabase failed:", error);
    return NextResponse.json({ message: "دریافت گزارش ناموفق بود." }, { status: 500 });
  }
}
