create or replace function public.move_contact_stage(
  p_contact_id uuid,
  p_stage_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  old_stage_kind public.stage_system_kind;
  target_stage_kind public.stage_system_kind;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  perform pg_catalog.set_config('app.pipeline_rpc', 'on', true);

  begin
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = p_contact_id
    for update;

    if not found then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if not coalesce(public.can_see_contact(p_contact_id), false) then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if p_stage_id is not null then
      select stage.system_kind
      into target_stage_kind
      from public.pipeline_stages as stage
      where stage.id = p_stage_id
        and stage.active;

      if not found then
        raise exception using
          errcode = '22023',
          message = 'Target stage must be active';
      end if;
    end if;

    if contact_record.stage_id is not distinct from p_stage_id then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      return;
    end if;

    if target_stage_kind in ('won', 'lost') then
      raise exception using
        errcode = '22023',
        message = 'Use mark_won or mark_lost for terminal stages';
    end if;

    select stage.system_kind
    into old_stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if old_stage_kind = 'won' then
      raise exception using
        errcode = '42501',
        message = 'Sale must be reverted first';
    end if;

    if old_stage_kind = 'lost' then
      update public.contacts
      set stage_id = p_stage_id,
          assignee_kind = case
            when target_stage_kind = 'disqualified'::public.stage_system_kind
              and contact_record.assignee_kind = 'ai'::public.assignee_kind
            then case
              when auth.uid() is not null then 'user'::public.assignee_kind
              else 'none'::public.assignee_kind
            end
            else contact_record.assignee_kind
          end,
          assignee_user_id = case
            when target_stage_kind = 'disqualified'::public.stage_system_kind
              and contact_record.assignee_kind = 'ai'::public.assignee_kind
            then auth.uid()
            else contact_record.assignee_user_id
          end,
          lost_reason_id = null,
          lost_comment = null,
          lost_at = null,
          lost_variant_id = null,
          lost_expected_price = null,
          lost_where = null,
          lost_back_in_stock_alert = false,
          recovery_date = null
      where id = p_contact_id;
    else
      update public.contacts
      set stage_id = p_stage_id,
          assignee_kind = case
            when target_stage_kind = 'disqualified'::public.stage_system_kind
              and contact_record.assignee_kind = 'ai'::public.assignee_kind
            then case
              when auth.uid() is not null then 'user'::public.assignee_kind
              else 'none'::public.assignee_kind
            end
            else contact_record.assignee_kind
          end,
          assignee_user_id = case
            when target_stage_kind = 'disqualified'::public.stage_system_kind
              and contact_record.assignee_kind = 'ai'::public.assignee_kind
            then auth.uid()
            else contact_record.assignee_user_id
          end
      where id = p_contact_id;
    end if;
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
end;
$$;

revoke all on function public.move_contact_stage(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.move_contact_stage(uuid, uuid)
to authenticated;
