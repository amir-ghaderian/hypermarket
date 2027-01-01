import type { SupabaseClient } from "@supabase/supabase-js";
import { formatToman } from "@/lib/format";

/**
 * منطق مشترک قیمت‌گذاری اقلام فاکتور فروش.
 *
 * قاعدهٔ کسب‌وکار: «قیمت فروش هر کالا هرگز نباید از بهای خرید همان کالا کمتر شود.»
 * منبع بهای خرید، ستون واقعی `product_variants.purchase_price_toman` است.
 * هم مسیر ثبت فاکتور (POST /api/sales) و هم مسیر بررسی زندهٔ قیمت
 * (POST /api/sales/price-check) از همین توابع استفاده می‌کنند تا قاعده یک‌جا
 * اعمال شود و قابل دور زدن از سمت رابط کاربری نباشد.
 */

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SaleVariant = {
  id: string;
  product_id: string;
  variant_code: string;
  variant_label: string | null;
  sale_unit: string | null;
  sale_price_toman: number | null;
  purchase_price_toman: number | null;
};

/** کاربران مجاز به دیدن بهای خرید (هم‌راستا با canSeePurchase در /api/inventory). */
export function canSeePurchaseCost(role: string): boolean {
  return role === "admin";
}

/** بهای خرید کالا (حداقل قیمت فروش مجاز). مقدار نامعتبر یا صفر یعنی محدودیتی اعمال نمی‌شود. */
export function purchaseCost(variant: Pick<SaleVariant, "purchase_price_toman">): number {
  const cost = Number(variant.purchase_price_toman ?? 0);
  return Number.isFinite(cost) && cost > 0 ? Math.round(cost) : 0;
}

export function isBelowPurchaseCost(
  unitPrice: number,
  variant: Pick<SaleVariant, "purchase_price_toman">,
): boolean {
  return unitPrice < purchaseCost(variant);
}

/**
 * پیام فارسی نقض قاعده. برای کاربران غیرمجاز (فروشنده) هیچ عددی از بهای خرید
 * در پیام نمی‌آید تا اطلاعات محرمانه لو نرود.
 */
export function belowCostMessage(
  name: string,
  unitPrice: number,
  variant: Pick<SaleVariant, "purchase_price_toman">,
  canSeeCost: boolean,
): string {
  if (!canSeeCost) {
    return `قیمت فروش «${name}» کمتر از بهای خرید آن است و مجاز نیست؛ قیمت را افزایش دهید.`;
  }
  return `قیمت فروش «${name}» (${formatToman(unitPrice)}) کمتر از بهای خرید (${formatToman(purchaseCost(variant))}) است و مجاز نیست.`;
}

export type ParsedSaleItem = { variantId: string; quantity: number; unitPrice: number | null };

/**
 * اعتبارسنجی و ادغام اقلام درخواست ثبت فاکتور.
 * `unitPrice` اختیاری است؛ نبودنش یعنی «قیمت فروش ثبت‌شدهٔ کالا».
 * قیمت تکراری متفاوت برای یک کالا پذیرفته نمی‌شود (هم‌راستا با ویرایش فاکتور).
 */
export function parseSaleItems(
  items: unknown,
): { items: ParsedSaleItem[] } | { error: string } {
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    return { error: "اقلام فاکتور معتبر نیست." };
  }
  const merged = new Map<string, { quantity: number; unitPrice: number | null }>();
  for (const item of items) {
    const row = item as { variantId?: unknown; quantity?: unknown; unitPrice?: unknown };
    const variantId = typeof row?.variantId === "string" ? row.variantId.trim() : "";
    const quantity = Number(row?.quantity);
    if (
      !UUID_RE.test(variantId) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 100000
    ) {
      return { error: "تعداد یا کالای انتخاب‌شده معتبر نیست." };
    }
    let unitPrice: number | null = null;
    const rawPrice = row?.unitPrice;
    if (rawPrice !== undefined && rawPrice !== null && rawPrice !== "") {
      const price = Number(rawPrice);
      if (!Number.isSafeInteger(price) || price < 0) {
        return { error: "قیمت فروش یکی از اقلام معتبر نیست." };
      }
      unitPrice = price;
    }
    const current = merged.get(variantId);
    if (current) {
      if (current.unitPrice !== unitPrice) {
        return { error: "قیمت یک کالای تکراری در فاکتور باید یکسان باشد." };
      }
      current.quantity += quantity;
    } else {
      merged.set(variantId, { quantity, unitPrice });
    }
  }
  return {
    items: [...merged].map(([variantId, row]) => ({
      variantId,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
    })),
  };
}

/** اعتبارسنجی اقلام بررسی زندهٔ قیمت (بدون تعداد). */
export function parsePriceCheckItems(
  items: unknown,
): { items: { variantId: string; unitPrice: number }[] } | { error: string } {
  if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
    return { error: "اقلام بررسی‌شده معتبر نیست." };
  }
  const parsed: { variantId: string; unitPrice: number }[] = [];
  for (const item of items) {
    const row = item as { variantId?: unknown; unitPrice?: unknown };
    const variantId = typeof row?.variantId === "string" ? row.variantId.trim() : "";
    const unitPrice = Number(row?.unitPrice);
    if (!UUID_RE.test(variantId) || !Number.isSafeInteger(unitPrice) || unitPrice < 0) {
      return { error: "کالا یا قیمت بررسی‌شده معتبر نیست." };
    }
    parsed.push({ variantId, unitPrice });
  }
  return { items: parsed };
}

/** خواندن واریانت‌های واقعی کالاها از Supabase. */
export async function loadSaleVariants(
  supabase: SupabaseClient,
  variantIds: string[],
): Promise<Map<string, SaleVariant>> {
  if (!variantIds.length) return new Map();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, product_id, variant_code, variant_label, sale_unit, sale_price_toman, purchase_price_toman",
    )
    .in("id", variantIds);
  if (error) throw error;
  return new Map(((data ?? []) as SaleVariant[]).map((row) => [row.id, row]));
}

/** نام کالاها (برای پیام‌های فارسی و فاکتور). */
export async function loadProductNames(
  supabase: SupabaseClient,
  productIds: string[],
): Promise<Map<string, string>> {
  if (!productIds.length) return new Map();
  const { data, error } = await supabase.from("products").select("id, name").in("id", productIds);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [String(row.id), String(row.name)]));
}

export type PriceFloorResult = {
  variantId: string;
  ok: boolean;
  unitPrice: number;
  /** حداقل قیمت مجاز؛ فقط برای کاربران مجاز به دیدن بهای خرید مقدار دارد. */
  minPrice: number | null;
  message: string;
};

/** بررسی قاعدهٔ بهای خرید برای فهرستی از اقلام. */
export function evaluatePriceFloor(args: {
  entries: { variantId: string; unitPrice: number }[];
  variants: Map<string, SaleVariant>;
  productNames: Map<string, string>;
  canSeeCost: boolean;
}): PriceFloorResult[] {
  const { entries, variants, productNames, canSeeCost } = args;
  return entries.map(({ variantId, unitPrice }) => {
    const variant = variants.get(variantId);
    if (!variant) {
      return {
        variantId,
        ok: false,
        unitPrice,
        minPrice: null,
        message: "کالای انتخاب‌شده پیدا نشد.",
      };
    }
    const name =
      productNames.get(variant.product_id) ?? variant.variant_code ?? "کالای نامشخص";
    const ok = !isBelowPurchaseCost(unitPrice, variant);
    return {
      variantId,
      ok,
      unitPrice,
      minPrice: canSeeCost ? purchaseCost(variant) : null,
      message: ok ? "" : belowCostMessage(name, unitPrice, variant, canSeeCost),
    };
  });
}
