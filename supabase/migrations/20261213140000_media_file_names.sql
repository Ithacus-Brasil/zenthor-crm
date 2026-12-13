alter table public.messages
add column media_file_name text;

grant insert (media_file_name) on table public.messages to authenticated;
