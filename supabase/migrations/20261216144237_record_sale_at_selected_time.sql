-- Extend record_sale with an explicit Tehran-localized sale timestamp.
-- The original eight-argument function remains available to existing callers.
create or replace function public.record_sale(
  p_invoice_number text,
  p_channel text,
  p_discount bigint,
  p_notes text,
  p_created_by bigint,
  p_customer_id bigint,
  p_paid_amount bigint,
  p_items jsonb,
  p_sold_at timestamptz
) returns bigint
language plpgsql
set search_path = public
as $$
declare
  it jsonb;
  v_id uuid;
  v_qty integer;
  v_price bigint;
  v_cost bigint;
  v_gross bigint := 0;
  v_total bigint;
  v_paid bigint;
  v_sale_id bigint;
begin
  if p_invoice_number is null or btrim(p_invoice_number) = '' then
    raise exception 'BAD_INVOICE' using errcode = '22023';
  end if;
  if p_channel is null or p_channel not in ('in_store','online') then
    raise exception 'BAD_CHANNEL: %', p_channel using errcode = '22023';
  end if;
  if p_sold_at is null then
    raise exception 'BAD_SOLD_AT' using errcode = '22023';
  end if;
  -- محدودیت زمانی منطقی: ثبت فاکتور روزهای گذشته مجاز است،
  -- ولی تاریخ نامعقول یا آیندهٔ دور پذیرفته نمی‌شود.
  if p_sold_at < timestamptz '2000-01-01 00:00:00+00'
     or p_sold_at > clock_timestamp() + interval '1 hour' then
    raise exception 'BAD_SOLD_AT: %', p_sold_at using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_SALE' using errcode = '22023';
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'BAD_ITEM: each line must be an object' using errcode = '22023';
    end if;
    begin
      v_id := (it->>'variant_id')::uuid;
      v_qty := (it->>'quantity')::integer;
      v_price := coalesce((it->>'unit_price')::bigint, 0);
      v_cost := coalesce((it->>'unit_cost')::bigint, 0);
    exception when others then
      raise exception 'BAD_ITEM: invalid line %', it using errcode = '22023';
    end;
    if v_id is null then
      raise exception 'BAD_ITEM: variant_id is required' using errcode = '22023';
    end if;
    if v_qty is null or v_qty < 1 or v_qty > 100000 then
      raise exception 'BAD_QTY: %', v_qty using errcode = '22023';
    end if;
    if v_price < 0 or v_cost < 0 then
      raise exception 'BAD_PRICE: %', v_price using errcode = '22023';
    end if;
    v_gross := v_gross + v_price * v_qty;
  end loop;

  if p_discount is null or p_discount < 0 or p_discount > v_gross then
    raise exception 'BAD_DISCOUNT: %', p_discount using errcode = '22023';
  end if;
  v_total := v_gross - p_discount;
  v_paid := coalesce(p_paid_amount, v_total);
  if v_paid < 0 or v_paid > v_total then
    raise exception 'BAD_PAID: %', v_paid using errcode = '22023';
  end if;

  insert into sales (invoice_number, total_amount, discount, notes, created_by, customer_id, paid_amount, channel, sold_at)
  values (p_invoice_number, v_total, p_discount, p_notes, p_created_by, p_customer_id, v_paid, p_channel, p_sold_at)
  returning id into v_sale_id;

  for it in select value from jsonb_array_elements(p_items) loop
    v_id := (it->>'variant_id')::uuid;
    v_qty := (it->>'quantity')::integer;
    v_price := coalesce((it->>'unit_price')::bigint, 0);
    v_cost := coalesce((it->>'unit_cost')::bigint, 0);
    insert into sale_items (sale_id, variant_id, quantity, unit_price, unit_cost)
    values (v_sale_id, v_id, v_qty, v_price, v_cost);
    perform adjust_inventory(v_id, -v_qty, 'sale', p_invoice_number, null);
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.record_sale(text, text, bigint, text, bigint, bigint, bigint, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_sale(text, text, bigint, text, bigint, bigint, bigint, jsonb, timestamptz)
  to service_role;
