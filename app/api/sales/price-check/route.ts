import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  canSeePurchaseCost,
  evaluatePriceFloor,
  loadProductNames,
  loadSaleVariants,
  parsePriceCheckItems,
} from "@/lib/sale-pricing";

export const dynamic = "force-dynamic";

/**
 * بررسی زندهٔ قیمت فروش اقلام فاکتور، پیش از ثبت.
 *
 * رابط کاربری صفحهٔ صدور فاکتور با هر تغییر قیمت، همین مسیر را صدا می‌زند تا
 * قاعدهٔ «قیمت فروش کمتر از بهای خرید» را همان‌جا نشان دهد؛ ولی این بررسی
 * جای اعتبارسنجی نهایی را نمی‌گیرد و مسیر ثبت فاکتور (POST /api/sales) هم
 * مستقل همان قاعده را اعمال می‌کند.
 *
 * برای کاربرانی که اجازهٔ دیدن بهای خرید را ندارند (فروشنده) در پاسخ فقط
 * «مجاز / غیرمجاز» برمی‌گردد و `minPrice` همیشه null است؛ هیچ عددی از بهای
 * خرید لو نمی‌رود.
 */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ message: "ابتدا وارد شوید." }, { status: 401 });

  try {
    const body = await request.json();
    const parsed = parsePriceCheckItems(body.items);
    if ("error" in parsed) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }

    const supabase = supabaseAdmin();
    const canSeeCost = canSeePurchaseCost(user.role);
    const variants = await loadSaleVariants(
      supabase,
      parsed.items.map((item) => item.variantId),
    );
    const productNames = await loadProductNames(supabase, [
      ...new Set([...variants.values()].map((variant) => variant.product_id)),
    ]);

    const results = evaluatePriceFloor({
      entries: parsed.items,
      variants,
      productNames,
      canSeeCost,
    });

    return NextResponse.json({
      success: true,
      canSeePurchase: canSeeCost,
      results,
    });
  } catch (error) {
    console.error("Sale price check failed:", error);
    return NextResponse.json({ message: "بررسی قیمت کالاها ناموفق بود." }, { status: 500 });
  }
}
