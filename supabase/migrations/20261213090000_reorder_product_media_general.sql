create or replace function public.reorder_product_media(
  p_product_id uuid,
  p_variant_id uuid,
  p_media_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  requested_count integer;
  distinct_count integer;
  matching_count integer;
  group_count integer;
  position_offset integer;
begin
  if not public.has_permission('inventory.edit') then
    raise exception 'inventory edit permission required' using errcode = '42501';
  end if;

  if p_product_id is null
    or p_media_ids is null
    or cardinality(p_media_ids) = 0
    or cardinality(p_media_ids) > 100
  then
    raise exception 'invalid media reorder request' using errcode = '22023';
  end if;

  requested_count := cardinality(p_media_ids);
  select count(distinct media_id)::integer into distinct_count
  from unnest(p_media_ids) as requested(media_id);

  if distinct_count <> requested_count then
    raise exception 'invalid media reorder request' using errcode = '22023';
  end if;

  if p_variant_id is not null and not exists (
    select 1
    from public.product_variants as variant
    where variant.id = p_variant_id
      and variant.product_id = p_product_id
  ) then
    raise exception 'media does not belong to product variant'
      using errcode = '42501';
  end if;

  perform 1
  from public.product_media as media
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id
  order by media.id
  for update;

  select count(*)::integer into group_count
  from public.product_media as media
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id;

  select count(*)::integer into matching_count
  from public.product_media as media
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id
    and media.id = any(p_media_ids);

  if matching_count <> requested_count or group_count <> requested_count then
    raise exception 'media does not belong to product variant'
      using errcode = '42501';
  end if;

  select coalesce(max(media.position), -1) + requested_count + 1
    into position_offset
  from public.product_media as media
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id;

  update public.product_media as media
  set position = media.position + position_offset
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id;

  update public.product_media as media
  set position = array_position(p_media_ids, media.id) - 1
  where media.product_id = p_product_id
    and media.variant_id is not distinct from p_variant_id;
end;
$$;

revoke all on function public.reorder_product_media(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.reorder_product_media(uuid, uuid, uuid[]) to authenticated;
