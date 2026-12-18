-- Default role and permission data is seeded by migrations.
insert into public.deployment_environment (id, name)
values (1, 'local')
on conflict (id) do nothing;
