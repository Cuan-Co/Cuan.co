-- Rupiah has no cents in daily use. checkout_sale kept two decimals, so a total
-- shown as Rp 12.916 was stored as 12916.20 and exact cash was rejected.
-- Round each line, the discount, and the tax to whole rupiah, as the app does.
-- Existing sales are not changed. Running this again does nothing.
do $migration$
declare
  target constant regprocedure := 'public.checkout_sale(uuid,jsonb,numeric,text,numeric)'::regprocedure;
  definition text := pg_get_functiondef(target);
  rounding text[];
  roundings constant text[] := array[
    ['round(v_item.price * v_line.quantity, 2)', 'round(v_item.price * v_line.quantity)', '2'],
    ['round(coalesce(p_discount, 0), 2)', 'round(coalesce(p_discount, 0))', '1'],
    ['round((v_subtotal - v_discount) * v_tax_percent / 100, 2)', 'round((v_subtotal - v_discount) * v_tax_percent / 100)', '1']
  ];
  found integer;
  already_done integer := 0;
begin
  foreach rounding slice 1 in array roundings loop
    found := (length(definition) - length(replace(definition, rounding[1], ''))) / length(rounding[1]);
    if found = 0 and position(rounding[2] in definition) > 0 then
      already_done := already_done + 1;
    elsif found <> rounding[3]::integer then
      raise exception 'checkout_sale differs from the expected version near: %. Nothing was changed.', rounding[1];
    end if;
    definition := replace(definition, rounding[1], rounding[2]);
  end loop;

  if already_done = 0 then
    execute definition;
  elsif already_done < array_length(roundings, 1) then
    raise exception 'checkout_sale is only partly updated. Nothing was changed.';
  end if;
end;
$migration$;
