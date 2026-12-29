import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { resolveProductImage } from "@/lib/product-image";

function validAmount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;

  const number = Number(value);

  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

/** اعتبارسنجی مبلغ اختیاری؛ مقدار خالی معتبر است و به null تبدیل می‌شود. */
function optionalAmount(
  value: unknown,
): { value: number | null; valid: boolean } {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return { value: null, valid: true };
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number < 0) {
    return { value: null, valid: false };
  }

  return { value: number, valid: true };
}

/** فهرست محصولات و تنوع‌ها همراه با موجودی از Supabase */
export async function GET() {
  const user = await currentUser();

  if (!user) {
    return NextResponse.json(
      { message: "ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  try {
    const supabase = supabaseAdmin();

    const [productsResult, variantsResult, balancesResult] =
      await Promise.all([
        supabase
          .from("products")
          .select(
            "id, product_code, name, category, subcategory, description, image, old_price",
          ),
        supabase
          .from("product_variants")
          .select(
            "id, product_id, variant_code, variant_label, sale_unit, purchase_price_toman, sale_price_toman",
          ),
        supabase
          .from("inventory_balances")
          .select("variant_id, quantity, quantity_confirmed"),
      ]);

    if (productsResult.error) throw productsResult.error;
    if (variantsResult.error) throw variantsResult.error;
    if (balancesResult.error) throw balancesResult.error;

    const productById = new Map(
      (productsResult.data ?? []).map((p) => [p.id, p]),
    );

    const balanceByVariant = new Map(
      (balancesResult.data ?? []).map((b) => [b.variant_id, b]),
    );

    const isAdmin = user.role === "admin";

    const products = (variantsResult.data ?? [])
      .map((variant) => {
        const product = productById.get(variant.product_id);
        const balance = balanceByVariant.get(variant.id);

        return {
          product_id: variant.product_id,
          product_code: product?.product_code ?? null,
          name: product?.name ?? variant.variant_code,
          category: product?.category ?? null,
          subcategory: product?.subcategory ?? null,
          description: product?.description ?? null,
          image: product?.image ?? null,
          old_price: product?.old_price ?? null,
          variant_id: variant.id,
          variant_code: variant.variant_code,
          variant_label: variant.variant_label,
          sale_unit: variant.sale_unit,
          purchase_price: isAdmin
            ? (variant.purchase_price_toman ?? null)
            : null,
          sale_price: variant.sale_price_toman ?? null,
          stock: balance ? Number(balance.quantity ?? 0) : null,
        };
      })
      .sort(
        (a, b) =>
          (a.product_code ?? "").localeCompare(b.product_code ?? "") ||
          a.variant_code.localeCompare(b.variant_code),
      );

    return NextResponse.json({ success: true, products });
  } catch (error) {
    console.error("Products fetch from Supabase failed:", error);

    return NextResponse.json(
      { success: false, message: "دریافت کالاها ناموفق بود." },
      { status: 500 },
    );
  }
}

/** ثبت محصول جدید با کد خودکار توسط تابع Supabase */
export async function POST(request: Request) {
  const user = await currentUser();

  if (!user) {
    return NextResponse.json(
      { message: "ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();

    const name = String(body.name ?? "").trim().slice(0, 150);
    const variantLabel = String(body.variantLabel ?? "")
      .trim()
      .slice(0, 80);
    const saleUnit = String(body.saleUnit ?? "")
      .trim()
      .slice(0, 50);

    const isAdmin = user.role === "admin";

    // قیمت خرید برای مدیر اختیاری است؛ مقدار خالی به null تبدیل می‌شود.
    // برای کاربران غیرمدیر، مقدار پیش‌فرض قبلی حفظ شده است.
    const purchasePriceResult = isAdmin
      ? optionalAmount(body.purchasePrice)
      : { value: 0, valid: true };

    const purchasePrice = purchasePriceResult.value;

    const salePrice = validAmount(body.salePrice);

    const stock = isAdmin
      ? validAmount(body.stock)
      : 0;

    const oldPrice =
      body.oldPrice === null ||
      body.oldPrice === undefined ||
      body.oldPrice === ""
        ? null
        : validAmount(body.oldPrice);

    if (!name) {
      return NextResponse.json(
        { success: false, message: "نام مدل الزامی است." },
        { status: 400 },
      );
    }

    if (!saleUnit) {
      return NextResponse.json(
        {
          success: false,
          message: "واحد فروش الزامی است (مثلاً عدد).",
        },
        { status: 400 },
      );
    }

    if (
      !purchasePriceResult.valid ||
      salePrice === null ||
      stock === null ||
      (body.oldPrice !== null &&
        body.oldPrice !== undefined &&
        body.oldPrice !== "" &&
        oldPrice === null)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "قیمت‌ها و تعداد باید عدد صحیح و غیرمنفی باشند.",
        },
        { status: 400 },
      );
    }

    const resolvedImage = await resolveProductImage(body.image);

    if ("error" in resolvedImage) {
      return NextResponse.json(
        { success: false, message: resolvedImage.error },
        { status: 400 },
      );
    }

    const supabase = supabaseAdmin();

    // ثبت محصول، تنوع، کد خودکار و موجودی اولیه
    // همگی توسط یک تابع و در یک تراکنش Supabase انجام می‌شوند.
    const { data, error: createError } = await supabase.rpc(
      "create_product_auto_code",
      {
        p_name: name,
        p_category:
          String(body.category ?? "").trim().slice(0, 50) || null,
        p_subcategory: null,
        p_description:
          String(body.description ?? "").trim().slice(0, 1000) || null,
        p_image: resolvedImage.value,
        p_variants: [
          {
            variant_label: variantLabel || saleUnit,
            sale_unit: saleUnit,
            purchase_price_toman: purchasePrice,
            sale_price_toman: salePrice,
            initial_stock: stock,
          },
        ],
      },
    );

    if (createError) throw createError;

    const result = data as {
      success?: boolean;
      product_id?: string;
      product_code?: string;
      variants?: Array<{
        variant_id?: string;
        variant_code?: string;
        initial_stock?: number;
      }>;
    };

    if (
      !result?.success ||
      !result.product_id ||
      !result.product_code ||
      !result.variants?.[0]?.variant_id
    ) {
      throw new Error("INVALID_PRODUCT_CREATION_RESULT");
    }

    const variantId = result.variants[0].variant_id;

    // قیمت قبل از تخفیف در تابع فعلی RPC وجود ندارد؛
    // پس از ثبت موفق محصول، این فیلد جداگانه ذخیره می‌شود.
    let warning: string | null = null;

    if (oldPrice !== null) {
      const { error: priceError } = await supabase
        .from("products")
        .update({ old_price: oldPrice })
        .eq("id", result.product_id);

      if (priceError) {
        console.error("Product old price update failed:", priceError);
        warning =
          "محصول ثبت شد، اما قیمت قبل از تخفیف ذخیره نشد.";
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "کالا با موفقیت ثبت شد.",
        productId: result.product_id,
        variantId,
        code: result.product_code,
        variantCode: result.variants[0].variant_code,
        warning,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Product creation failed:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          "ثبت کالا انجام نشد. اطلاعات ورودی و اتصال Supabase را بررسی کن.",
      },
      { status: 500 },
    );
  }
}

/** ویرایش محصول و تنوع؛ فقط مدیر */
export async function PATCH(request: Request) {
  const user = await currentUser();

  if (!user) {
    return NextResponse.json(
      { message: "ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  if (user.role !== "admin") {
    return NextResponse.json(
      { message: "فقط مدیر اجازهٔ ویرایش کالا را دارد." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();

    const productId = String(body.productId ?? "").trim();
    const variantId = String(body.variantId ?? "").trim();
    const name = String(body.name ?? "").trim().slice(0, 150);
    const productCode = String(body.productCode ?? "").trim().slice(0, 40);
    const subcategory = String(body.subcategory ?? "").trim().slice(0, 50);
    const variantCode = String(body.variantCode ?? "").trim().slice(0, 80);
    const variantLabel = String(body.variantLabel ?? "").trim().slice(0, 80);
    const saleUnit = String(body.saleUnit ?? "").trim().slice(0, 50);

    // قیمت خرید اختیاری است؛ مقدار خالی معتبر و برابر null است.
    const purchasePriceResult = optionalAmount(body.purchasePrice);
    const purchasePrice = purchasePriceResult.value;

    const salePrice = validAmount(body.salePrice);
    const stock = validAmount(body.stock);

    const oldPrice =
      body.oldPrice === null ||
      body.oldPrice === undefined ||
      body.oldPrice === ""
        ? null
        : validAmount(body.oldPrice);

    if (!productId || !variantId) {
      return NextResponse.json(
        { success: false, message: "شناسهٔ کالا معتبر نیست." },
        { status: 400 },
      );
    }

    if (!name) {
      return NextResponse.json(
        { success: false, message: "نام مدل الزامی است." },
        { status: 400 },
      );
    }

    if (!saleUnit) {
      return NextResponse.json(
        { success: false, message: "واحد فروش الزامی است." },
        { status: 400 },
      );
    }

    if (
      !purchasePriceResult.valid ||
      salePrice === null ||
      stock === null ||
      (body.oldPrice !== null &&
        body.oldPrice !== undefined &&
        body.oldPrice !== "" &&
        oldPrice === null)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "قیمت‌ها و تعداد باید عدد صحیح و غیرمنفی باشند.",
        },
        { status: 400 },
      );
    }

    if (productCode && !/^K-[0-9]{3,}$/.test(productCode)) {
      return NextResponse.json(
        { success: false, message: "کد محصول معتبر نیست." },
        { status: 400 },
      );
    }

    const resolvedImage = await resolveProductImage(body.image);

    if ("error" in resolvedImage) {
      return NextResponse.json(
        { success: false, message: resolvedImage.error },
        { status: 400 },
      );
    }

    const supabase = supabaseAdmin();

    const { data: variant, error: variantLookupError } = await supabase
      .from("product_variants")
      .select("id, product_id")
      .eq("id", variantId)
      .eq("product_id", productId)
      .maybeSingle();

    if (variantLookupError) throw variantLookupError;

    if (!variant) {
      return NextResponse.json(
        { success: false, message: "کالای موردنظر پیدا نشد." },
        { status: 404 },
      );
    }

    if (productCode) {
      const { data: clash, error: clashError } = await supabase
        .from("products")
        .select("id")
        .eq("product_code", productCode)
        .neq("id", productId)
        .maybeSingle();

      if (clashError) throw clashError;

      if (clash) {
        return NextResponse.json(
          {
            success: false,
            message: "این کد محصول قبلاً استفاده شده است.",
          },
          { status: 409 },
        );
      }
    }

    const productPatch: Record<string, unknown> = {
      name,
      category:
        String(body.category ?? "").trim().slice(0, 50) || null,
      subcategory: subcategory || null,
      description:
        String(body.description ?? "").trim().slice(0, 1000) || null,
      image: resolvedImage.value,
      old_price: oldPrice,
      updated_at: new Date().toISOString(),
    };

    if (productCode) {
      productPatch.product_code = productCode;
    }

    const { error: productUpdateError } = await supabase
      .from("products")
      .update(productPatch)
      .eq("id", productId);

    if (productUpdateError) throw productUpdateError;

    const variantPatch: Record<string, unknown> = {
      variant_label: variantLabel || saleUnit,
      sale_unit: saleUnit,
      purchase_price_toman: purchasePrice,
      sale_price_toman: salePrice,
    };

    if (variantCode) {
      variantPatch.variant_code = variantCode;
    }

    const { error: variantUpdateError } = await supabase
      .from("product_variants")
      .update(variantPatch)
      .eq("id", variantId);

    if (variantUpdateError) {
      if (variantUpdateError.code === "23505") {
        return NextResponse.json(
          {
            success: false,
            message: "این کد واریانت قبلاً استفاده شده است.",
          },
          { status: 409 },
        );
      }

      throw variantUpdateError;
    }

    const { data: balance, error: balanceError } = await supabase
      .from("inventory_balances")
      .select("quantity")
      .eq("variant_id", variantId)
      .maybeSingle();

    if (balanceError) throw balanceError;

    const current = Number(balance?.quantity ?? 0);
    const delta = stock - current;

    if (delta !== 0) {
      const { error: adjustError } = await supabase.rpc(
        "adjust_inventory",
        {
          p_variant_id: variantId,
          p_delta: delta,
          p_reason: "manual",
          p_reference: variantId,
          p_note: `ویرایش دستی موجودی: ${current} → ${stock}`,
        },
      );

      if (adjustError) throw adjustError;
    }

    return NextResponse.json({
      success: true,
      message: "اطلاعات کالا با موفقیت اصلاح شد.",
    });
  } catch (error) {
    console.error("Product update failed:", error);

    return NextResponse.json(
      { success: false, message: "اصلاح اطلاعات کالا انجام نشد." },
      { status: 500 },
    );
  }
}

/** حذف امن محصول؛ فقط مدیر */
export async function DELETE(request: Request) {
  const user = await currentUser();

  if (!user) {
    return NextResponse.json(
      { message: "ابتدا وارد شوید." },
      { status: 401 },
    );
  }

  if (user.role !== "admin") {
    return NextResponse.json(
      { message: "فقط مدیر اجازهٔ حذف کالا را دارد." },
      { status: 403 },
    );
  }

  let body: { productId?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "درخواست نامعتبر است." },
      { status: 400 },
    );
  }

  const productId = String(body.productId ?? "").trim();

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      productId,
    )
  ) {
    return NextResponse.json(
      { success: false, message: "شناسهٔ کالا معتبر نیست." },
      { status: 400 },
    );
  }

  try {
    const supabase = supabaseAdmin();

    const { data, error } = await supabase.rpc(
      "delete_product_if_empty",
      { p_product_id: productId },
    );

    if (error) {
      if (
        error.code === "PGRST202" ||
        /could not find the function/i.test(error.message)
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "تابع حذف امن روی دیتابیس نصب نشده است (migration 0002 هنوز اجرا نشده).",
          },
          { status: 503 },
        );
      }

      throw error;
    }

    const result = (data ?? {}) as {
      ok?: boolean;
      message?: string;
      deleted_name?: string;
      deleted_code?: string;
    };

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          message: result.message || "حذف این کالا مجاز نیست.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `کالای «${result.deleted_name ?? ""}» (کد ${
        result.deleted_code ?? "—"
      }) برای همیشه حذف شد.`,
    });
  } catch (error) {
    console.error("Product delete failed:", error);

    return NextResponse.json(
      { success: false, message: "حذف کالا انجام نشد." },
      { status: 500 },
    );
  }
}