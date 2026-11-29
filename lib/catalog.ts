import { supabaseAdmin } from "@/lib/supabase-admin";
import type { Product } from "@/types/product";

type ProductRow = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  image: string | null;
  old_price: number | null;
};
type VariantRow = {
  id: string;
  product_id: string;
  variant_code: string | null;
  variant_label: string | null;
  sale_unit: string | null;
  sale_price_toman: number | null;
};
type BalanceRow = { variant_id: string; quantity: number | null };

/**
 * کاتالوگ فروشگاه مستقیماً از Supabase خوانده می‌شود (همان منبع پنل مدیریت):
 * نام/دسته/توضیح/تصویر از products، قیمت از product_variants و موجودی از inventory_balances.
 */
export async function getStoreProducts(): Promise<Product[]> {
  const supabase = supabaseAdmin();

  const [productsResult, variantsResult, balancesResult] = await Promise.all([
    supabase.from("products").select("id, name, category, description, image, old_price"),
    supabase
      .from("product_variants")
      .select("id, product_id, variant_code, variant_label, sale_unit, sale_price_toman"),
    supabase.from("inventory_balances").select("variant_id, quantity"),
  ]);
  if (productsResult.error) throw productsResult.error;
  if (variantsResult.error) throw variantsResult.error;
  if (balancesResult.error) throw balancesResult.error;

  const productById = new Map((productsResult.data ?? []).map((p) => [p.id, p as ProductRow]));

  // موجودی فعلی فقط از inventory_balances خوانده می‌شود؛ اگر ردیفی نباشد
  // یا مقدارش ثبت نشده باشد، عددی حدس زده نمی‌شود.
  const balanceByVariant = new Map<string, number>();
  for (const balance of balancesResult.data ?? []) {
    if (balance.quantity == null) continue;
    balanceByVariant.set(balance.variant_id, Number(balance.quantity));
  }

  return (variantsResult.data ?? [])
    .flatMap((variant) => {
      const row = variant as VariantRow;
      const product = productById.get(row.product_id);
      if (!product) return [];

      // دسته‌بندی واقعی محصول؛ اگر خالی/NULL باشد خالی می‌ماند
      // و در فروشگاه زیر «سایر محصولات» نمایش داده می‌شود.
      const category = (product.category ?? "").trim();

      const image = product.image && product.image.trim() !== "" ? product.image : "/file.svg";

      return [{
        id: row.id,
        variantId: row.id,
        modelId: row.product_id,
        variantLabel: row.variant_label ?? undefined,
        variantCode: row.variant_code ?? undefined,
        saleUnit: row.sale_unit ?? undefined,
        name: product.name ?? "",
        category: category as Product["category"],
        description: product.description ?? "",
        image,
        price: row.sale_price_toman ?? undefined,
        oldPrice: product.old_price ?? undefined,
        stock: balanceByVariant.get(row.id),
      } satisfies Product];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
