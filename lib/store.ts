import { supabaseAdmin } from "@/lib/supabase-admin";
import { userCount } from "@/lib/auth";

/**
 * مشخصات فروشگاه در Supabase و جدول `public.store_settings` نگه‌داری می‌شود
 * (setting_key / setting_value). هیچ داده‌ای روی فایل‌سیستم محلی نوشته نمی‌شود
 * تا استقرار روی Vercel قابل اتکا باشد.
 */
export type StoreProfile = {
  storeType: string;
  products: string;
  storeName: string;
  phone: string;
  address: string;
};

/** نگاشت فیلدهای فرم به کلیدهای setting_key (بدون تغییر نام فیلدهای فرم). */
const SETTING_KEYS: Record<keyof StoreProfile, string> = {
  storeType: "store_type",
  products: "products",
  storeName: "store_name",
  phone: "phone",
  address: "address",
};

const EMPTY_PROFILE: StoreProfile = { storeType: "", products: "", storeName: "", phone: "", address: "" };

export async function getStoreProfile(): Promise<StoreProfile> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase.from("store_settings").select("setting_key, setting_value");
  if (error) throw error;
  const values = new Map((data ?? []).map((row) => [row.setting_key, row.setting_value ?? ""]));
  const profile = { ...EMPTY_PROFILE };
  for (const [field, key] of Object.entries(SETTING_KEYS) as [keyof StoreProfile, string][]) {
    profile[field] = values.get(key) ?? "";
  }
  return profile;
}

export async function storeSetupComplete(): Promise<boolean> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("store_settings")
    .select("setting_value")
    .eq("setting_key", SETTING_KEYS.storeName)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.setting_value?.trim());
}

export async function saveStoreProfile(profile: StoreProfile, allowExisting = false) {
  const supabase = supabaseAdmin();

  if (!allowExisting) {
    // راه‌اندازی اولیه فقط وقتی مجاز است که کاربری وجود نداشته باشد و نام فروشگاه ثبت نشده باشد.
    if ((await userCount()) > 0) {
      throw new Error("راه‌اندازی فروشگاه قبلاً انجام شده است.");
    }
    const { data, error } = await supabase
      .from("store_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEYS.storeName)
      .maybeSingle();
    if (error) throw error;
    if (data?.setting_value?.trim()) {
      throw new Error("راه‌اندازی فروشگاه قبلاً انجام شده است.");
    }
  }

  // یک upsert با همهٔ کلیدها: در سمت دیتابیس یک دستور اتمیک است،
  // پس یا همهٔ مقادیر ذخیره می‌شوند یا هیچ‌کدام (بدون اطلاعات نیمه‌ناقص).
  const rows = (Object.keys(SETTING_KEYS) as (keyof StoreProfile)[]).map((field) => ({
    setting_key: SETTING_KEYS[field],
    setting_value: profile[field] ?? "",
  }));
  const { error: upsertError } = await supabase.from("store_settings").upsert(rows, { onConflict: "setting_key" });
  if (upsertError) throw upsertError;
}
