-- ============================================================================
-- Hypermarket — 0002 : safe permanent product deletion (admin-only, atomic)
-- ----------------------------------------------------------------------------
-- WHAT THIS DOES
--   Adds ONE function that deletes a product (and all of its variants) ONLY IF
--   the product is completely free of operational history:
--     * no stock_movements for any of its variants
--     * no sale_items for any of its variants
--     * no purchase_items for any of its variants
--     * inventory balance of every variant is 0 (or there is no balance row)
--   All checks and the deletes run inside a SINGLE transaction (one function
--   call), so a failure can never leave a half-deleted product behind.
--
-- WHAT THIS DOES *NOT* DO
--   * No DROP / DELETE / UPDATE of any existing table, row, policy or trigger.
--   * No product / variant / inventory / sales data is touched by running this
--     migration. It only creates a function; nothing is deleted here.
--   * No physical image file is ever removed (images may be shared between
--     products).
--   * Idempotent: CREATE OR REPLACE, safe to re-run.
--
-- HOW TO RUN
--   Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
--   This file is NOT executed automatically; it must be run manually.
--
-- NOTE: the function only DELETES from inventory_balances / product_variants /
-- products (the product's own, history-free rows). It never touches sales,
-- sale_items, purchase_items or stock_movements.
-- ============================================================================

create or replace function delete_product_if_empty(p_product_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_name         text;
  v_code         text;
  v_variants     uuid[];
  v_stock        numeric;
  v_movements    integer;
  v_sales        integer;
  v_purchases    integer;
begin
  select name, product_code
    into v_name, v_code
    from products
   where id = p_product_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND',
             'message', 'کالای موردنظر پیدا نشد.');
  end if;

  select array_agg(id) into v_variants
    from product_variants
   where product_id = p_product_id;

  if v_variants is not null then
    select coalesce(sum(quantity), 0) into v_stock
      from inventory_balances
     where variant_id = any (v_variants);

    select count(*) into v_movements
      from stock_movements
     where variant_id = any (v_variants);

    select count(*) into v_sales
      from sale_items
     where variant_id = any (v_variants);

    select count(*) into v_purchases
      from purchase_items
     where variant_id = any (v_variants);

    if v_movements > 0 then
      return jsonb_build_object('ok', false, 'reason', 'HAS_MOVEMENTS',
               'message', format('این کالا %s سابقهٔ گردش انبار دارد و قابل حذف نیست.', v_movements));
    end if;

    if v_sales > 0 then
      return jsonb_build_object('ok', false, 'reason', 'HAS_SALES',
               'message', 'این کالا سابقهٔ فروش دارد و قابل حذف نیست.');
    end if;

    if v_purchases > 0 then
      return jsonb_build_object('ok', false, 'reason', 'HAS_PURCHASES',
               'message', 'این کالا سابقهٔ خرید دارد و قابل حذف نیست.');
    end if;

    if coalesce(v_stock, 0) <> 0 then
      return jsonb_build_object('ok', false, 'reason', 'HAS_STOCK',
               'message', format('موجودی این کالا صفر نیست (%s)؛ ابتدا موجودی را به صفر برسانید.', v_stock));
    end if;

    -- only the product's own, history-free rows are removed
    delete from inventory_balances where variant_id = any (v_variants);
    delete from product_variants    where product_id  = p_product_id;
  end if;

  delete from products where id = p_product_id;

  return jsonb_build_object('ok', true, 'deleted_name', v_name, 'deleted_code', v_code);
end;
$$;

-- Server-only: the Next.js routes call it with the secret (service_role) key.
revoke all on function delete_product_if_empty(uuid) from public, anon, authenticated;
grant execute on function delete_product_if_empty(uuid) to service_role;

-- ============================================================================
-- DONE — schema only. No row is deleted by running this file.
-- ============================================================================
