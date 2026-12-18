update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'text/plain')
where id = 'files'
  and not ('text/plain' = any(allowed_mime_types));
