-- The hosted project keeps the logic in the private schema. Its public functions only pass calls on.
-- Copied from the project on 25 December 2026, before the financial records migration.
alter function public.has_business_role(uuid, text[]) rename to policy_role_check;
alter function public.policy_role_check(uuid, text[]) set schema private;
alter function public.is_business_member(uuid) set schema private;
alter function public.touch_updated_at() set schema private;
alter function public.on_business_created() set schema private;
alter function public.adjust_stock(uuid, uuid, numeric, text) set schema private;
alter function public.cancel_sale(uuid, text) set schema private;

do $$
declare
  target regprocedure;
begin
  foreach target in array array['private.adjust_stock(uuid,uuid,numeric,text)', 'private.cancel_sale(uuid,text)']::regprocedure[] loop
    execute replace(pg_get_functiondef(target), 'public.has_business_role', 'private.has_business_role');
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION public.adjust_stock(p_business_id uuid, p_item_id uuid, p_new_quantity numeric, p_note text DEFAULT 'Penyesuaian stok'::text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.adjust_stock(p_business_id, p_item_id, p_new_quantity, p_note);
$function$;

CREATE OR REPLACE FUNCTION public.cancel_sale(p_sale_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select private.cancel_sale(p_sale_id, p_reason);
$function$;

revoke all on function public.adjust_stock(uuid, uuid, numeric, text), public.cancel_sale(uuid, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, numeric, text), public.cancel_sale(uuid, text) to authenticated;
grant usage on schema private to authenticated;
