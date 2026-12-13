create or replace function public.refresh_latest_message_preview()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest_message public.messages;
begin
  perform 1
  from public.conversations as conversation
  where conversation.id = new.conversation_id
  for update;

  if not found then
    return new;
  end if;

  select message.*
  into latest_message
  from public.messages as message
  where message.conversation_id = new.conversation_id
    and message.sender_kind <> 'system'
  order by message.created_at desc, message.seq desc
  limit 1;

  if not found or latest_message.id is distinct from new.id then
    return new;
  end if;

  update public.conversations as conversation
  set last_message_preview = pg_catalog.left(
    coalesce(
      nullif(new.body, ''),
      nullif(new.caption, ''),
      case new.type
        when 'image' then '📷 Foto'
        when 'video' then '🎥 Vídeo'
        when 'audio' then '🎤 Áudio'
        when 'document' then '📄 Documento'
        when 'location' then '📍 Localização'
        when 'sticker' then 'Figurinha'
        when 'reaction' then 'Reação'
        when 'unsupported' then 'Mensagem não suportada'
        else null
      end
    ),
    140
  )
  where conversation.id = new.conversation_id;

  return new;
end;
$$;

revoke all on function public.refresh_latest_message_preview()
from public, anon, authenticated;

create trigger messages_refresh_latest_preview_after_edit
after update of body, caption on public.messages
for each row
when (
  new.sender_kind <> 'system'
  and (
    new.body is distinct from old.body
    or new.caption is distinct from old.caption
  )
)
execute function public.refresh_latest_message_preview();
