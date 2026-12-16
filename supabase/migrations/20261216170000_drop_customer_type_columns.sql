-- حذف کامل طبقه‌بندی مشتری (عادی/عمده) و تخفیف دائمی مشتری.
-- همهٔ مشتریان یکسان هستند و تخفیف فقط در سطح هر فاکتور (درصد مستقل) ثبت می‌شود.
--
-- نکته: این Migration فقط دو ستون را حذف می‌کند؛
--   * ردیف‌های جدول customers دست‌نخورده می‌مانند،
--   * فاکتورها، اقلام فاکتور و سابقهٔ فروش تغییری نمی‌کنند،
--   * هیچ جدول یا تابع دیگری به این دو ستون وابسته نیست
--     (بررسی شد: در Migrationهای قبلی، توابع و کد اپلیکیشن هیچ ارجاعی به آن‌ها ندارد).
--
-- در انتهای این فایل، دستور بازگشت (rollback) به‌صورت کامنت آمده است.
alter table public.customers
  drop column if exists customer_type,
  drop column if exists wholesale_discount_percent;

-- rollback (در صورت نیاز):
-- alter table public.customers
--   add column if not exists customer_type text not null default 'regular'
--     check (customer_type in ('regular', 'wholesale')),
--   add column if not exists wholesale_discount_percent integer not null default 10
--     check (wholesale_discount_percent between 0 and 100);
