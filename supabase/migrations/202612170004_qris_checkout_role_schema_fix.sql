-- The hosted project keeps its role helper in the private schema.
-- Update the public RPC used by the browser without changing its existing body.
do $migration$
declare
  function_definition text;
begin
  if to_regprocedure('private.has_business_role(uuid,text[])') is null then
    raise exception 'private.has_business_role(uuid, text[]) is required for checkout.';
  end if;
  if to_regprocedure('public.checkout_sale(uuid,jsonb,numeric,text,numeric)') is null then
    raise exception 'public.checkout_sale(uuid, jsonb, numeric, text, numeric) is missing.';
  end if;

  select pg_get_functiondef('public.checkout_sale(uuid,jsonb,numeric,text,numeric)'::regprocedure)
    into function_definition;
  if position('public.has_business_role' in function_definition) = 0 then
    -- On a new project the previous migration already uses the private helper.
    if position('private.has_business_role' in function_definition) > 0 then
      return;
    end if;
    raise exception 'Expected public.checkout_sale to use has_business_role.';
  end if;

  function_definition := replace(
    function_definition,
    'public.has_business_role',
    'private.has_business_role'
  );
  execute function_definition;
end;
$migration$;
