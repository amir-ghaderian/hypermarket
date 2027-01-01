/**
 * یکسان‌سازی متن فارسی برای جست‌وجو (ارقام فارسی/عربی، ی و ک عربی، نیم‌فاصله).
 *
 * جست‌وجوی کالا و مشتری در پنل مدیریت از همین تابع استفاده می‌کند تا نتیجهٔ
 * جست‌وجو در همهٔ بخش‌ها یکسان باشد.
 */
export function normalizeFaText(value: string): string {
  return value
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, "")
    .toLowerCase();
}
