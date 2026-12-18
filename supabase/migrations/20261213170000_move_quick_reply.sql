create or replace function public.move_quick_reply(
  p_id uuid,
  p_direction text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  reply_ids uuid[];
  current_index integer;
  neighbor_index integer;
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied';
  end if;

  if p_id is null or p_direction is null
    or p_direction not in ('up', 'down')
  then
    raise exception using
      errcode = '22023',
      message = 'Invalid quick reply move';
  end if;

  perform reply.id
  from public.quick_replies as reply
  where reply.kind = 'quick_reply'
  order by reply.position, reply.title, reply.id
  for update;

  with dense_positions as (
    select
      reply.id,
      (
        pg_catalog.row_number() over (
          order by reply.position, reply.title, reply.id
        ) - 1
      )::integer as position
    from public.quick_replies as reply
    where reply.kind = 'quick_reply'
  )
  update public.quick_replies as reply
  set position = dense_positions.position
  from dense_positions
  where reply.id = dense_positions.id
    and reply.position is distinct from dense_positions.position;

  select pg_catalog.array_agg(reply.id order by reply.position, reply.title, reply.id)
  into reply_ids
  from public.quick_replies as reply
  where reply.kind = 'quick_reply';

  current_index := pg_catalog.array_position(reply_ids, p_id);
  if current_index is null then
    return;
  end if;

  neighbor_index := current_index
    + case when p_direction = 'up' then -1 else 1 end;
  if neighbor_index < 1
    or neighbor_index > pg_catalog.cardinality(reply_ids)
  then
    return;
  end if;

  update public.quick_replies as reply
  set position = case
    when reply.id = reply_ids[current_index] then neighbor_index - 1
    else current_index - 1
  end
  where reply.id in (reply_ids[current_index], reply_ids[neighbor_index]);
end;
$$;

revoke all on function public.move_quick_reply(uuid, text)
from public, anon;
grant execute on function public.move_quick_reply(uuid, text)
to authenticated;
