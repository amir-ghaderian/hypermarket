-- Admin invoice editing and voiding. Apply only after reviewing this migration.
-- All mutations are atomic; request keys make retries safe.
alter table sales add column if not exists voided_at timestamptz;
alter table sales add column if not exists voided_by bigint references users(id);

create table if not exists sale_management_requests (
  request_id uuid primary key,
  sale_id bigint not null references sales(id),
  action text not null check (action in ('edit', 'void')),
  completed_at timestamptz
);
revoke all on sale_management_requests from public, anon, authenticated;
grant all on sale_management_requests to service_role;

create table if not exists sale_management_history (
  id bigint generated always as identity primary key,
  request_id uuid not null unique,
  sale_id bigint not null references sales(id),
  action text not null check (action in ('edit', 'void')),
  actor_id bigint references users(id),
  old_data jsonb not null,
  recorded_at timestamptz not null default now()
);
revoke all on sale_management_history from public, anon, authenticated;
grant all on sale_management_history to service_role;

create or replace function manage_sale(
  p_sale_id bigint,
  p_action text,
  p_request_id uuid,
  p_customer_id bigint,
  p_discount bigint,
  p_paid_amount bigint,
  p_items jsonb,
  p_actor_id bigint
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  old_sale sales%rowtype;
  it jsonb;
  v_id uuid;
  v_qty integer;
  v_price bigint;
  v_cost bigint;
  v_gross bigint := 0;
  v_total bigint;
  v_inserted integer;
  v_return_exists boolean;
begin
  if p_action is null or p_action not in ('edit','void') or p_request_id is null then
    raise exception 'BAD_REQUEST' using errcode = '22023';
  end if;
  select * into old_sale from sales where id = p_sale_id for update;
  if not found then raise exception 'SALE_NOT_FOUND' using errcode = 'P0002'; end if;
  insert into sale_management_requests(request_id, sale_id, action)
  values (p_request_id, p_sale_id, p_action) on conflict (request_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    if exists(select 1 from sale_management_requests where request_id=p_request_id and sale_id=p_sale_id and action=p_action) then
      return jsonb_build_object('duplicate', true, 'sale_id', p_sale_id);
    end if;
    raise exception 'REQUEST_ID_REUSED' using errcode = '23505';
  end if;
  if old_sale.voided_at is not null then raise exception 'SALE_VOIDED' using errcode = '22023'; end if;
  select exists(select 1 from sales_returns where sale_id = p_sale_id) into v_return_exists;
  if v_return_exists then raise exception 'SALE_HAS_RETURNS' using errcode = '22023'; end if;

  insert into sale_management_history(request_id,sale_id,action,actor_id,old_data)
  values (
    p_request_id,p_sale_id,p_action,p_actor_id,
    jsonb_build_object(
      'invoice_number',old_sale.invoice_number,'total_amount',old_sale.total_amount,
      'discount',old_sale.discount,'paid_amount',old_sale.paid_amount,
      'customer_id',old_sale.customer_id,'sold_at',old_sale.sold_at,
      'items',coalesce((select jsonb_agg(jsonb_build_object(
        'variant_id',si.variant_id,'quantity',si.quantity,'unit_price',si.unit_price,'unit_cost',si.unit_cost
      ) order by si.variant_id) from sale_items si where si.sale_id=p_sale_id),'[]'::jsonb)
    )
  );

  if p_action = 'void' then
    for it in select jsonb_build_object('variant_id', variant_id, 'quantity', quantity)
      from sale_items where sale_id=p_sale_id order by variant_id loop
      v_id := (it->>'variant_id')::uuid; v_qty := (it->>'quantity')::integer;
      perform adjust_inventory(v_id, v_qty, 'manual', old_sale.invoice_number, 'Invoice void stock restore');
    end loop;
    update sales set voided_at=now(), voided_by=p_actor_id where id=p_sale_id;
    update sale_management_requests set completed_at=clock_timestamp() where request_id=p_request_id;
    return jsonb_build_object('duplicate', false, 'sale_id', p_sale_id);
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then
    raise exception 'BAD_ITEMS' using errcode = '22023';
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    begin
      v_id := (it->>'variant_id')::uuid;
      v_qty := (it->>'quantity')::integer;
      v_price := (it->>'unit_price')::bigint;
      v_cost := coalesce((it->>'unit_cost')::bigint,0);
    exception when others then raise exception 'BAD_ITEM' using errcode = '22023'; end;
    if v_qty is null or v_qty<1 or v_qty>100000 or v_price is null or v_price<0 or v_cost<0 then
      raise exception 'BAD_ITEM' using errcode = '22023';
    end if;
    v_gross := v_gross + v_qty*v_price;
  end loop;
  if p_discount is null or p_discount<0 or p_discount>v_gross then raise exception 'BAD_DISCOUNT' using errcode='22023'; end if;
  v_total := v_gross-p_discount;
  if p_paid_amount is null or p_paid_amount<0 or p_paid_amount>v_total then raise exception 'BAD_PAID' using errcode='22023'; end if;
  if p_customer_id is not null and not exists(select 1 from customers where id=p_customer_id) then raise exception 'BAD_CUSTOMER' using errcode='22023'; end if;

  -- Restore old quantities first, then apply the replacement sale. PostgreSQL rolls
  -- everything back if a new line cannot be fulfilled.
  for it in select jsonb_build_object('variant_id', variant_id, 'quantity', quantity)
    from sale_items where sale_id=p_sale_id order by variant_id loop
    v_id := (it->>'variant_id')::uuid; v_qty := (it->>'quantity')::integer;
    perform adjust_inventory(v_id, v_qty, 'manual', old_sale.invoice_number, 'Invoice edit stock restore');
  end loop;
  delete from sale_items where sale_id=p_sale_id;
  for it in select value from jsonb_array_elements(p_items) order by value->>'variant_id' loop
    v_id := (it->>'variant_id')::uuid; v_qty := (it->>'quantity')::integer;
    v_price := (it->>'unit_price')::bigint; v_cost := coalesce((it->>'unit_cost')::bigint,0);
    insert into sale_items(sale_id,variant_id,quantity,unit_price,unit_cost) values(p_sale_id,v_id,v_qty,v_price,v_cost);
    perform adjust_inventory(v_id, -v_qty, 'sale', old_sale.invoice_number, 'Invoice edit stock apply');
  end loop;
  update sales set customer_id=p_customer_id, discount=p_discount, total_amount=v_total, paid_amount=p_paid_amount where id=p_sale_id;
  update sale_management_requests set completed_at=clock_timestamp() where request_id=p_request_id;
  return jsonb_build_object('duplicate', false, 'sale_id', p_sale_id);
end;
$$;
revoke all on function manage_sale(bigint,text,uuid,bigint,bigint,bigint,jsonb,bigint) from public, anon, authenticated;
grant execute on function manage_sale(bigint,text,uuid,bigint,bigint,bigint,jsonb,bigint) to service_role;
