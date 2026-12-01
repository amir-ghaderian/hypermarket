/**
 * مرتب‌سازی کد کالا بر اساس «عدد» کد (نه ترتیب متنی).
 *
 * کدهایی مثل «K-001» و «K-1000» باید به‌صورت عددی صعودی مرتب شوند:
 * ۱ … ۹۹۹ پیش از ۱۰۰۰ و ۱۰۰۰ پیش از ۱۰۰۱. مقایسهٔ متنی این ترتیب را
 * بر هم می‌زند («K-1000» متنی کوچک‌تر از «K-999» است)، پس عدد کد استخراج می‌شود.
 */

/** مقدار عددی کد کالا؛ اگر کد عدد نداشته باشد null برمی‌گردد. */
export function productCodeValue(code: string | null | undefined): number | null {
  const match = String(code ?? "").match(/\d+/);
  if (!match) return null;
  const value = parseInt(match[0], 10);
  return Number.isFinite(value) ? value : null;
}

/** مقایسهٔ صعودی کد کالا بر مبنای عدد؛ کدهای بدون عدد در انتها قرار می‌گیرند. */
export function compareProductCodes(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const na = productCodeValue(a);
  const nb = productCodeValue(b);

  if (na === null && nb === null) {
    return String(a ?? "").localeCompare(String(b ?? ""));
  }
  if (na === null) return 1;
  if (nb === null) return -1;
  if (na !== nb) return na - nb;
  return String(a ?? "").localeCompare(String(b ?? ""));
}
