-- Add customer classification and default wholesale discount settings.
-- Existing customers remain regular customers and existing sales are unchanged.
alter table public.customers
  add column if not exists customer_type text not null default 'regular'
    check (customer_type in ('regular', 'wholesale')),
  add column if not exists wholesale_discount_percent integer not null default 10
    check (wholesale_discount_percent between 0 and 100);
