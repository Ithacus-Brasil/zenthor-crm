insert into public.permissions (key, description)
values ('sales.revert', 'Revert sales')
on conflict (key) do update
set description = excluded.description;

insert into public.role_permissions (role_key, permission_key)
values ('admin', 'sales.revert')
on conflict do nothing;

delete from public.role_permissions
where permission_key = 'contacts.export'
  and role_key in ('seller', 'manager');

revoke update on table public.sales from authenticated;

drop policy if exists sales_update_visible on public.sales;

create or replace function public.revert_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sale_record public.sales%rowtype;
begin
  if not public.has_permission('sales.revert') then
    raise exception using
      errcode = '42501',
      message = 'Reverting sales requires sales.revert';
  end if;

  select sale.*
  into sale_record
  from public.sales as sale
  where sale.id = p_sale_id
  for update;

  if not found then
    raise exception using
      errcode = '42501',
      message = 'Sale is not visible';
  end if;

  if sale_record.reverted_at is not null then
    raise exception using
      errcode = '22023',
      message = 'Sale already reverted';
  end if;

  update public.sales
  set reverted_at = pg_catalog.now()
  where id = p_sale_id;
end;
$$;

revoke all on function public.revert_sale(uuid)
from public, anon;
grant execute on function public.revert_sale(uuid)
to authenticated;
