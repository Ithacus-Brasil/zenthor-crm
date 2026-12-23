alter table public.quick_replies
  drop constraint quick_replies_shortcut_format,
  add constraint quick_replies_shortcut_format
  check (
    shortcut ~ '^[a-z0-9_àáâãäçèéêëìíîïñòóôõöùúûü-]{1,32}$'
    and shortcut = normalize(shortcut, NFC)
  );
