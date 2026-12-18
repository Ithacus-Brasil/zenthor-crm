alter table public.visits
  add column confirmed_at timestamptz;

create or replace function public.confirm_visit(p_visit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_contact_id uuid;
  locked_contact_id uuid;
  visit_record public.visits%rowtype;
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.id
  into locked_contact_id
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into visit_record
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or visit_record.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(visit_record.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if visit_record.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  if visit_record.confirmed_at is null then
    update public.visits
    set confirmed_at = pg_catalog.now()
    where id = p_visit_id;

    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      visit_contact_id,
      'visit_confirmed'::public.activity_type,
      pg_catalog.jsonb_build_object('visit_id', p_visit_id),
      'user'::public.actor_kind,
      auth.uid()
    );
  end if;
end;
$$;

revoke all on function public.confirm_visit(uuid)
from public, anon, authenticated;
grant execute on function public.confirm_visit(uuid)
to authenticated;
