alter table public.permissions
  add column area text not null default 'system'
    constraint permissions_area_check check (
      area in (
        'contacts',
        'sales',
        'inventory',
        'ai',
        'settings',
        'dashboard',
        'system'
      )
    ),
  add column label_pt text,
  add column description_pt text,
  add column position integer not null default 0;

insert into public.permissions (
  key,
  description,
  area,
  label_pt,
  description_pt,
  position
)
values
  (
    'contacts.view_all',
    'View all contacts',
    'contacts',
    'Ver todos os contatos',
    'Vê contatos e conversas de todos os vendedores, não só os seus.',
    1
  ),
  (
    'contacts.claim',
    'Assume unassigned contacts',
    'contacts',
    'Assumir leads sem dono',
    'Pode assumir um lead que ainda não tem vendedor.',
    2
  ),
  (
    'contacts.reassign',
    'Reassign contacts',
    'contacts',
    'Reatribuir contatos',
    'Muda o vendedor responsável por um contato ou tarefa.',
    3
  ),
  (
    'contacts.import',
    'Import contacts from CSV',
    'contacts',
    'Importar contatos',
    'Importa contatos de uma planilha CSV.',
    4
  ),
  (
    'contacts.export',
    'Export contacts',
    'contacts',
    'Exportar contatos',
    'Baixa a lista de contatos em CSV.',
    5
  ),
  (
    'contacts.delete',
    'Permanently delete contacts',
    'contacts',
    'Excluir contatos',
    'Apaga um contato e o histórico dele de vez.',
    6
  ),
  (
    'contacts.anonymize',
    'Anonymise contacts (LGPD)',
    'contacts',
    'Anonimizar contatos (LGPD)',
    'Apaga os dados pessoais de um contato a pedido dele.',
    7
  ),
  (
    'sales.revert',
    'Revert sales',
    'sales',
    'Desfazer vendas',
    'Desfaz uma venda registrada por engano.',
    1
  ),
  (
    'stages.edit',
    'Edit pipeline stages',
    'sales',
    'Editar etapas do funil',
    'Cria, renomeia e reordena as etapas do Pipeline.',
    2
  ),
  (
    'inventory.edit',
    'Edit inventory',
    'inventory',
    'Editar estoque',
    'Cria modelos, edita informações, fotos e arquivos e lança entradas e saídas.',
    1
  ),
  (
    'prices.edit',
    'Edit product prices',
    'inventory',
    'Editar preços',
    'Define e altera o preço dos modelos.',
    2
  ),
  (
    'ai.configure',
    'Configure the AI agent',
    'ai',
    'Configurar a IA',
    'Acessa e altera as telas da IA.',
    1
  ),
  (
    'settings.edit',
    'Edit store settings',
    'settings',
    'Editar dados da loja',
    'Altera loja, horários, origens e motivos de perda.',
    1
  ),
  (
    'templates.edit',
    'Edit message templates',
    'settings',
    'Editar mensagens',
    'Edita respostas rápidas e mensagens automáticas.',
    2
  ),
  (
    'users.manage',
    'Manage users and roles',
    'settings',
    'Gerenciar usuários e perfis',
    'Cria usuários, troca o perfil deles e edita os perfis.',
    3
  ),
  (
    'dashboard.view_all',
    'View all dashboard data',
    'dashboard',
    'Ver painel de todos',
    'Vê os números de todos os vendedores no Painel.',
    1
  ),
  (
    'targets.edit',
    'Edit sales targets',
    'dashboard',
    'Editar metas',
    'Define as metas mensais.',
    2
  ),
  (
    'costs.manage',
    'Manage CRM costs',
    'dashboard',
    'Gerenciar custos',
    'Vê e edita os custos do CRM e recebe o alerta de orçamento da IA.',
    3
  ),
  (
    'whatsapp.manage',
    'Manage the WhatsApp connection',
    'system',
    'Gerenciar WhatsApp',
    'Conecta e desconecta o WhatsApp da loja.',
    1
  ),
  (
    'system.manage',
    'Manage system and demo data',
    'system',
    'Ver sistema e dados de demonstração',
    'Acessa Ajustes › Sistema, gera ou remove dados de demonstração e recebe alertas do sistema.',
    2
  ),
  (
    'audit.view',
    'View the audit log',
    'system',
    'Ver histórico de alterações',
    'Consulta o registro de alterações.',
    3
  )
on conflict (key) do update
set
  description = coalesce(public.permissions.description, excluded.description),
  area = excluded.area,
  label_pt = excluded.label_pt,
  description_pt = excluded.description_pt,
  position = excluded.position;

alter table public.permissions
  alter column label_pt set not null,
  alter column description_pt set not null;

alter table public.roles
  alter column name_pt set not null;

update public.roles
set is_system = true
where key in ('admin', 'manager', 'seller');

create unique index roles_name_pt_lower_uidx
on public.roles (pg_catalog.lower(name_pt));

create trigger roles_audit_row_change
after insert or update or delete on public.roles
for each row
execute function public.audit_row_change();

insert into public.role_permissions (role_key, permission_key)
values
  ('seller', 'inventory.edit'),
  ('seller', 'ai.configure'),
  ('seller', 'contacts.claim')
on conflict (role_key, permission_key) do nothing;

delete from public.role_permissions
where role_key = 'seller'
  and permission_key = 'prices.edit';

insert into public.role_permissions (role_key, permission_key)
select 'admin', permission.key
from public.permissions as permission
on conflict (role_key, permission_key) do nothing;

create or replace function public.has_permission(p text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.active
      and (
        profile.role_key = 'admin'
        or exists (
          select 1
          from public.role_permissions as role_permission
          where role_permission.role_key = profile.role_key
            and role_permission.permission_key = p
        )
      )
  )
$$;

revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.role_has_permission(
  p_role text,
  p text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_role = 'admin', false)
    or exists (
      select 1
      from public.role_permissions as role_permission
      where role_permission.role_key = p_role
        and role_permission.permission_key = p
    )
$$;

revoke all on function public.role_has_permission(text, text)
from public, anon, authenticated;

create or replace function public.create_role(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_name text;
  role_key text;
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  role_name := pg_catalog.btrim(coalesce(p_name, ''));
  if pg_catalog.char_length(role_name) not between 1 and 40 then
    raise exception using
      errcode = '22023',
      message = 'Role name must contain between 1 and 40 characters';
  end if;

  if exists (
    select 1
    from public.roles as role
    where pg_catalog.lower(role.name_pt) = pg_catalog.lower(role_name)
  ) then
    raise exception using
      errcode = '23505',
      message = 'duplicate_role_name';
  end if;

  role_key := 'perfil_'
    || pg_catalog.left(
      pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
      12
    );

  insert into public.roles (key, name_pt, is_system)
  values (role_key, role_name, false);

  return role_key;
end;
$$;

revoke all on function public.create_role(text) from public, anon;
grant execute on function public.create_role(text) to authenticated;

create or replace function public.rename_role(p_key text, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_name text;
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  if p_key = 'admin' then
    raise exception using
      errcode = '42501',
      message = 'The admin role cannot be renamed';
  end if;

  role_name := pg_catalog.btrim(coalesce(p_name, ''));
  if pg_catalog.char_length(role_name) not between 1 and 40 then
    raise exception using
      errcode = '22023',
      message = 'Role name must contain between 1 and 40 characters';
  end if;

  if exists (
    select 1
    from public.roles as role
    where role.key <> p_key
      and pg_catalog.lower(role.name_pt) = pg_catalog.lower(role_name)
  ) then
    raise exception using
      errcode = '23505',
      message = 'duplicate_role_name';
  end if;

  update public.roles
  set name_pt = role_name
  where key = p_key;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'Role not found';
  end if;
end;
$$;

revoke all on function public.rename_role(text, text) from public, anon;
grant execute on function public.rename_role(text, text) to authenticated;

create or replace function public.delete_role(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_is_system boolean;
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  select role.is_system
  into role_is_system
  from public.roles as role
  where role.key = p_key;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'Role not found';
  end if;

  if coalesce(role_is_system, true) then
    raise exception using
      errcode = '42501',
      message = 'System roles cannot be deleted';
  end if;

  if exists (
    select 1
    from public.profiles as profile
    where profile.role_key = p_key
  ) then
    raise exception using
      errcode = '23503',
      message = 'role_in_use';
  end if;

  delete from public.roles
  where key = p_key;
exception
  when foreign_key_violation then
    raise exception using
      errcode = '23503',
      message = 'role_in_use';
end;
$$;

revoke all on function public.delete_role(text) from public, anon;
grant execute on function public.delete_role(text) to authenticated;

create or replace function public.set_role_permission(
  p_role text,
  p_permission text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  if p_role = 'admin' then
    raise exception using
      errcode = '42501',
      message = 'Admin permissions cannot be changed';
  end if;

  if p_enabled is null then
    raise exception using
      errcode = '22023',
      message = 'Permission state is required';
  end if;

  if p_enabled then
    insert into public.role_permissions (role_key, permission_key)
    values (p_role, p_permission)
    on conflict (role_key, permission_key) do nothing;
  else
    delete from public.role_permissions
    where role_key = p_role
      and permission_key = p_permission;
  end if;
end;
$$;

revoke all on function public.set_role_permission(text, text, boolean)
from public, anon;
grant execute on function public.set_role_permission(text, text, boolean)
to authenticated;

drop policy roles_select_authenticated on public.roles;
create policy roles_select_authenticated
on public.roles
for select
to authenticated
using (public.current_role_key() is not null);

drop policy permissions_select_authenticated on public.permissions;
create policy permissions_select_authenticated
on public.permissions
for select
to authenticated
using (public.current_role_key() is not null);

drop policy role_permissions_select_authenticated on public.role_permissions;
create policy role_permissions_select_authenticated
on public.role_permissions
for select
to authenticated
using (public.current_role_key() is not null);

revoke all on table
  public.roles,
  public.permissions,
  public.role_permissions
from public, anon, authenticated;
grant select on table
  public.roles,
  public.permissions,
  public.role_permissions
to authenticated;


create or replace function public.ai_usage_budget_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_month date;
  v_alert_month date;
  v_budget numeric(10, 2);
  v_spent numeric;
  v_month_names text[] := array[
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
  ];
begin
  if new.is_demo then
    return new;
  end if;

  begin
    select coalesce(settings.timezone, 'America/Sao_Paulo')
    into v_timezone
    from public.store_settings as settings
    where settings.id = 1;

    v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
    v_month := pg_catalog.date_trunc(
      'month',
      pg_catalog.now() at time zone v_timezone
    )::date;

    select settings.budget_alert_month
    into v_alert_month
    from public.cost_settings as settings
    where settings.id = 1;

    if v_alert_month = v_month then
      return new;
    end if;

    select settings.ai_budget_usd, settings.budget_alert_month
    into v_budget, v_alert_month
    from public.cost_settings as settings
    where settings.id = 1
    for update;

    if v_budget is null or v_alert_month = v_month then
      return new;
    end if;

    select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
    into v_spent
    from public.ai_usage_events as event
    where not event.is_demo
      and event.created_at >= v_month::timestamp without time zone
        at time zone v_timezone
      and event.created_at < (v_month + interval '1 month')::date
        ::timestamp without time zone at time zone v_timezone;

    if v_spent >= v_budget * 0.8 then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        'ai_budget'::public.notification_type,
        'IA usou 80% do limite mensal',
        'US$ ' || pg_catalog.to_char(v_spent, 'FM999999999999999990.00')
          || ' de US$ '
          || pg_catalog.to_char(v_budget, 'FM999999999999999990.00')
          || ' em ' || v_month_names[extract(month from v_month)::integer],
        '/painel'
      from public.profiles as profile
      where profile.active
        and public.role_has_permission(profile.role_key, 'costs.manage');

      update public.cost_settings
      set budget_alert_month = v_month
      where id = 1;
    end if;
  exception
    when others then
      return new;
  end;

  return new;
end;
$$;

create or replace function public.monitor_system_health(
  p_now timestamptz default pg_catalog.now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel_found boolean;
  v_channel_last_connected_at timestamptz;
  v_channel_status public.channel_status;
  v_channel_disconnected_since timestamptz;
  v_whatsapp_down boolean := false;
  v_heartbeat_count bigint;
  v_last_worker_beat timestamptz;
  v_worker_down boolean := false;
  v_alert_kind text;
  v_active_since timestamptz;
  v_condition boolean;
  v_outage_since timestamptz;
  v_title text;
  v_body text;
  v_link text;
  v_recovery_title text;
  v_recovery_body text;
  v_timezone text;
begin
  select
    channel.last_connected_at,
    channel.status,
    channel.disconnected_since
  into
    v_channel_last_connected_at,
    v_channel_status,
    v_channel_disconnected_since
  from public.channels as channel
  order by channel.created_at
  limit 1;

  v_channel_found := found;
  v_whatsapp_down := coalesce(v_channel_found
    and v_channel_last_connected_at is not null
    and v_channel_status <> 'connected'::public.channel_status
    and v_channel_disconnected_since <= p_now - interval '5 minutes',
    false
  );

  select
    count(*),
    max(heartbeat.last_beat_at)
  into v_heartbeat_count, v_last_worker_beat
  from public.worker_heartbeats as heartbeat;

  v_worker_down := coalesce(v_heartbeat_count > 0
    and v_last_worker_beat is not null
    and v_last_worker_beat <= p_now - interval '5 minutes',
    false
  );

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into v_timezone
  from public.store_settings as settings
  where settings.id = 1;

  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');

  for v_alert_kind in
    select alert.kind
    from public.system_alerts as alert
    order by alert.kind
  loop
    select alert.active_since
    into v_active_since
    from public.system_alerts as alert
    where alert.kind = v_alert_kind
    for update;

    if v_alert_kind = 'whatsapp_down' then
      v_condition := v_whatsapp_down;
      v_outage_since := v_channel_disconnected_since;
      v_title := 'WhatsApp desconectado há mais de 5 minutos';
      v_body := 'Mensagens não estão sendo recebidas. Reconecte em Ajustes › WhatsApp.';
      v_link := '/ajustes/whatsapp';
      v_recovery_title := 'WhatsApp reconectado';
      v_recovery_body := 'O WhatsApp voltou a se conectar.';
    else
      v_condition := v_worker_down;
      v_outage_since := v_last_worker_beat;
      v_title := 'Servidor de mensagens parado';
      v_body := 'Sem sinal do servidor desde '
        || pg_catalog.to_char(
          v_outage_since at time zone v_timezone,
          'HH24:MI'
        )
        || ' (horário da loja).';
      v_link := '/ajustes/sistema';
      v_recovery_title := 'Servidor de mensagens voltou';
      v_recovery_body := 'O servidor de mensagens voltou a enviar sinal.';
    end if;

    if v_condition and v_active_since is null then
      update public.system_alerts
      set
        active_since = v_outage_since,
        notified_at = p_now,
        resolved_at = null,
        updated_at = p_now
      where kind = v_alert_kind;

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        v_alert_kind::public.notification_type,
        v_title,
        v_body,
        v_link
      from public.profiles as profile
      where profile.active
        and public.role_has_permission(profile.role_key, 'system.manage');
    elsif not v_condition
      and v_active_since is not null
      and (
        v_alert_kind <> 'whatsapp_down'
        or not v_channel_found
        or v_channel_status = 'connected'::public.channel_status
      )
    then
      update public.system_alerts
      set
        active_since = null,
        resolved_at = p_now,
        updated_at = p_now
      where kind = v_alert_kind;

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        v_alert_kind::public.notification_type,
        v_recovery_title,
        v_recovery_body,
        '/ajustes/sistema'
      from public.profiles as profile
      where profile.active
        and public.role_has_permission(profile.role_key, 'system.manage');
    end if;
  end loop;
end;
$$;

create or replace function public.process_back_in_stock(
  p_variant_id uuid,
  p_job_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  global_enabled boolean;
  m11_record public.automation_messages%rowtype;
  variant_record public.product_variants%rowtype;
  product_record public.products%rowtype;
  variant_label text;
  suggested_message text;
  run_at timestamptz := pg_catalog.now();
  locked_contact_ids uuid[] := '{}'::uuid[];
  unassigned_count integer := 0;
  created_tasks integer := 0;
  created_notifications integer := 0;
  assigned_notifications integer := 0;
  manager_notifications integer := 0;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  select message.*
  into m11_record
  from public.automation_messages as message
  where message.code = 'M11'::public.automation_code;

  if not found or not coalesce(m11_record.enabled, false) then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  with locked as (
    select contact.id
    from public.contacts as contact
    join public.pipeline_stages as stage
      on stage.id = contact.stage_id
    where stage.system_kind = 'lost'::public.stage_system_kind
      and contact.lost_back_in_stock_alert
      and contact.lost_variant_id = p_variant_id
      and not contact.opt_out
      and not contact.automations_paused
      and contact.is_demo = false
    order by contact.id
    for update of contact
  )
  select coalesce(
    pg_catalog.array_agg(locked.id order by locked.id),
    '{}'::uuid[]
  )
  into locked_contact_ids
  from locked;

  select variant.*
  into variant_record
  from public.product_variants as variant
  where variant.id = p_variant_id
  for share;

  if not found or variant_record.quantity <= 0 then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  select product.*
  into product_record
  from public.products as product
  where product.id = variant_record.product_id;

  if not found then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  variant_label := pg_catalog.concat_ws(
    ' ',
    product_record.model,
    product_record.version,
    variant_record.color
  );
  suggested_message := pg_catalog.replace(
    m11_record.template,
    '{model}',
    variant_label
  );

  select pg_catalog.count(*)::integer
  into unassigned_count
  from public.contacts as contact
  join public.pipeline_stages as stage
    on stage.id = contact.stage_id
  where stage.system_kind = 'lost'::public.stage_system_kind
    and contact.lost_back_in_stock_alert
    and contact.lost_variant_id = p_variant_id
    and not contact.opt_out
    and not contact.automations_paused
    and contact.id = any(locked_contact_ids)
    and contact.is_demo = false
    and (
      contact.assignee_kind <> 'user'::public.assignee_kind
      or contact.assignee_user_id is null
      or not exists (
        select 1
        from public.profiles as assignee
        where assignee.id = contact.assignee_user_id
          and assignee.active
      )
    )
    and not exists (
      select 1
      from public.tasks as task
      where task.contact_id = contact.id
        and task.variant_id = p_variant_id
        and task.origin = 'back_in_stock'::public.task_origin
        and task.status = 'open'::public.task_status
    );

  with eligible as (
    select contact.id as contact_id, contact.assignee_user_id as assignee_id
    from public.contacts as contact
    join public.pipeline_stages as stage
      on stage.id = contact.stage_id
    join public.profiles as assignee
      on assignee.id = contact.assignee_user_id
    where stage.system_kind = 'lost'::public.stage_system_kind
      and contact.lost_back_in_stock_alert
      and contact.lost_variant_id = p_variant_id
      and not contact.opt_out
      and not contact.automations_paused
      and contact.id = any(locked_contact_ids)
    and contact.is_demo = false
      and contact.assignee_kind = 'user'::public.assignee_kind
      and assignee.active
      and not exists (
        select 1
        from public.tasks as task
        where task.contact_id = contact.id
          and task.variant_id = p_variant_id
          and task.origin = 'back_in_stock'::public.task_origin
          and task.status = 'open'::public.task_status
    )
    order by contact.id
  ),
  inserted_tasks as (
    insert into public.tasks (
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      suggested_message,
      origin,
      variant_id,
      dedupe_key
    )
    select
      variant_label || ' voltou ao estoque',
      'whatsapp'::public.task_type,
      eligible.contact_id,
      eligible.assignee_id,
      run_at,
      'high'::public.task_priority,
      suggested_message,
      'back_in_stock'::public.task_origin,
      p_variant_id,
      'back_in_stock:' || p_job_id::text || ':' || eligible.contact_id::text
    from eligible
    on conflict (dedupe_key) do nothing
    returning id, assignee_id
  ),
  grouped_tasks as (
    select
      inserted_tasks.assignee_id,
      pg_catalog.count(*)::integer as task_count,
      (pg_catalog.array_agg(inserted_tasks.id order by inserted_tasks.id))[1]
        as first_task_id
    from inserted_tasks
    group by inserted_tasks.assignee_id
  ),
  inserted_assignee_notifications as (
    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link
    )
    select
      grouped_tasks.assignee_id,
      'back_in_stock'::public.notification_type,
      variant_label || ' voltou ao estoque',
      'Avisar ' || grouped_tasks.task_count::text
        || ' cliente(s) perdido(s) por modelo ou cor indisponível',
      '/tarefas?tarefa=' || grouped_tasks.first_task_id::text
    from grouped_tasks
    returning id
  )
  select
    (select pg_catalog.count(*)::integer from inserted_tasks),
    (select pg_catalog.count(*)::integer
     from inserted_assignee_notifications)
  into created_tasks, assigned_notifications;

  if unassigned_count > 0 then
    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link
    )
    select
      profile.id,
      'back_in_stock'::public.notification_type,
      variant_label || ' voltou ao estoque',
      unassigned_count::text || ' cliente(s) sem responsável esperando',
      '/contatos'
    from public.profiles as profile
    where profile.active
      and public.role_has_permission(profile.role_key, 'contacts.reassign');

    get diagnostics manager_notifications = row_count;
  end if;

  created_notifications := assigned_notifications + manager_notifications;

  return pg_catalog.jsonb_build_object(
    'tasks_created', created_tasks,
    'notifications_created', created_notifications,
    'unassigned_contacts', unassigned_count
  );
end;
$$;

create or replace function public.process_handoff_alerts(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  conversation_id uuid;
  alert_minutes integer;
  processed_count integer := 0;
  notification_title text;
begin
  select settings.handoff_alert_minutes
  into alert_minutes
  from public.ai_settings as settings
  where settings.id = 1;

  for contact_record in
    select contact.*
    from public.contacts as contact
    where contact.handoff_alert_at <= p_now
    order by contact.handoff_alert_at, contact.id
    for update skip locked
  loop
    update public.contacts
    set handoff_alert_at = null
    where id = contact_record.id;

    processed_count := processed_count + 1;

    if contact_record.handoff_at is not null
      and not exists (
        select 1
        from public.pipeline_stages as stage
        where stage.id = contact_record.stage_id
          and stage.system_kind = 'disqualified'::public.stage_system_kind
      )
      and not exists (
        select 1
        from public.conversations as conversation
        join public.messages as message
          on message.conversation_id = conversation.id
        where conversation.contact_id = contact_record.id
          and message.sender_kind = 'user'::public.sender_kind
          and message.created_at > contact_record.handoff_at
      )
    then
      select conversation.id
      into conversation_id
      from public.conversations as conversation
      where conversation.contact_id = contact_record.id
      order by conversation.last_message_at desc nulls last, conversation.id
      limit 1;

      notification_title := 'Sem resposta: ' || coalesce(
        nullif(pg_catalog.btrim(contact_record.name), ''),
        contact_record.phone_e164,
        'contato'
      );

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        recipient.user_id,
        'handoff_no_reply'::public.notification_type,
        notification_title,
        'Lead da IA sem resposta há ' || alert_minutes::text || ' min',
        case
          when conversation_id is null then null
          else '/conversas?c=' || conversation_id::text
        end,
        contact_record.id,
        p_now
      from (
        select contact_record.assignee_user_id as user_id
        where contact_record.assignee_user_id is not null
        union
        select profile.id
        from public.profiles as profile
        where profile.active
          and public.role_has_permission(profile.role_key, 'contacts.reassign')
      ) as recipient
      join public.profiles as profile
        on profile.id = recipient.user_id
        and profile.active;
    end if;
  end loop;

  return processed_count;
end;
$$;

create or replace function public.import_contacts(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_input jsonb;
  v_ordinality bigint;
  v_row integer;
  v_field text;
  v_phone text;
  v_phone_digits text;
  v_alt_phone text;
  v_alt_phone_digits text;
  v_match_count integer;
  v_match_anonymized boolean;
  v_contact_id uuid;
  v_contact public.contacts%rowtype;
  v_stage text;
  v_stage_id uuid;
  v_stage_kind public.stage_system_kind;
  v_stage_matches integer;
  v_existing_stage_phase public.pipeline_phase;
  v_existing_stage_kind public.stage_system_kind;
  v_seller text;
  v_seller_id uuid;
  v_seller_matches integer;
  v_source text;
  v_source_id uuid;
  v_source_type public.source_type;
  v_source_matches integer;
  v_model text;
  v_model_id uuid;
  v_model_matches integer;
  v_lookup_key text;
  v_name text;
  v_city text;
  v_notes text;
  v_new_notes text;
  v_tags jsonb;
  v_tag_item jsonb;
  v_tag_name text;
  v_tag_id uuid;
  v_tag_matches integer;
  v_row_errors jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_created integer := 0;
  v_updated integer := 0;
  v_previous_actor_kind text;
  v_assignee_kind public.assignee_kind;
  v_assignee_user_id uuid;
begin
  if not public.has_permission('contacts.import') then
    raise exception using
      errcode = '42501',
      message = 'Contact import permission required';
  end if;

  if p_rows is null
    or pg_catalog.jsonb_typeof(p_rows) is distinct from 'array'
  then
    raise exception using
      errcode = '22023',
      message = 'Import rows must be a JSON array';
  end if;

  if pg_catalog.jsonb_array_length(p_rows) > 500 then
    raise exception using
      errcode = '22023',
      message = 'Contact imports are limited to 500 rows per batch';
  end if;

  v_previous_actor_kind := pg_catalog.current_setting('app.actor_kind', true);
  perform pg_catalog.set_config('app.actor_kind', 'user', true);

  for v_input, v_ordinality in
    select item.value, item.ordinality
    from pg_catalog.jsonb_array_elements(p_rows)
      with ordinality as item(value, ordinality)
  loop
    v_row := v_ordinality::integer + 1;
    v_field := 'row';
    v_row_errors := '[]'::jsonb;
    v_stage_id := null;
    v_seller_id := null;
    v_source_id := null;
    v_source_type := null;
    v_model_id := null;

    begin
      if pg_catalog.jsonb_typeof(v_input) <> 'object' then
        raise exception using
          errcode = '22023',
          message = 'Import row must be an object';
      end if;

      if nullif(v_input ->> 'row', '') is not null then
        v_row := (v_input ->> 'row')::integer;
      end if;

      if v_row < 2 then
        raise exception using
          errcode = '22023',
          message = 'Import row number is invalid';
      end if;

      v_field := 'phone';
      v_phone := pg_catalog.btrim(coalesce(v_input ->> 'phone', ''));
      if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Telefone inválido.'
          )
        );
        continue;
      end if;

      v_phone_digits := pg_catalog.regexp_replace(
        v_phone,
        '[^0-9]',
        '',
        'g'
      );
      v_alt_phone := null;
      v_alt_phone_digits := null;
      if v_phone_digits ~ '^55[0-9]{2}9[6-9][0-9]{7}$' then
        v_alt_phone_digits :=
          pg_catalog.substr(v_phone_digits, 1, 4)
          || pg_catalog.substr(v_phone_digits, 6);
      elsif v_phone_digits ~ '^55[0-9]{2}[6-9][0-9]{7}$' then
        v_alt_phone_digits :=
          pg_catalog.substr(v_phone_digits, 1, 4)
          || '9'
          || pg_catalog.substr(v_phone_digits, 5);
      end if;
      if v_alt_phone_digits is not null then
        v_alt_phone := '+' || v_alt_phone_digits;
      end if;

      select
        pg_catalog.count(*)::integer,
        coalesce(pg_catalog.bool_or(contact.anonymized_at is not null), false),
        (pg_catalog.array_agg(contact.id order by contact.id))[1]
      into v_match_count, v_match_anonymized, v_contact_id
      from public.contacts as contact
      where contact.phone_e164 in (v_phone, v_alt_phone)
        or pg_catalog.regexp_replace(
          pg_catalog.split_part(coalesce(contact.wa_jid, ''), '@', 1),
          '[^0-9]',
          '',
          'g'
        ) in (v_phone_digits, v_alt_phone_digits);

      if v_match_anonymized then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Contato anonimizado não pode ser enriquecido.'
          )
        );
        continue;
      end if;

      if v_match_count > 1 then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'phone',
            'message', 'Mais de um contato corresponde ao telefone.'
          )
        );
        continue;
      end if;

      v_name := nullif(pg_catalog.btrim(v_input ->> 'name'), '');
      v_city := nullif(pg_catalog.btrim(v_input ->> 'city'), '');
      v_notes := nullif(pg_catalog.btrim(v_input ->> 'notes'), '');
      v_stage := nullif(pg_catalog.btrim(v_input ->> 'stage'), '');
      v_seller := nullif(pg_catalog.btrim(v_input ->> 'seller'), '');
      v_source := nullif(pg_catalog.btrim(v_input ->> 'source'), '');
      v_model := nullif(pg_catalog.btrim(v_input ->> 'model'), '');
      v_tags := v_input -> 'tags';

      if pg_catalog.char_length(v_name) > 160 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'name',
            'message', 'Nome com mais de 160 caracteres.'
          )
        );
        v_name := null;
      end if;
      if pg_catalog.char_length(v_city) > 120 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'city',
            'message', 'Cidade com mais de 120 caracteres.'
          )
        );
        v_city := null;
      end if;
      if pg_catalog.char_length(v_notes) > 4000 then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'notes',
            'message', 'Observações com mais de 4000 caracteres.'
          )
        );
        v_notes := null;
      end if;

      if v_stage is not null then
        v_field := 'stage';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_stage));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(stage.id order by stage.id))[1],
          (pg_catalog.array_agg(stage.system_kind order by stage.id))[1]
        into v_stage_matches, v_stage_id, v_stage_kind
        from public.pipeline_stages as stage
        where stage.active
          and extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(stage.name))
          ) = v_lookup_key;

        if v_stage_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa não encontrada.'
            )
          );
          v_stage_id := null;
        elsif v_stage_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa ambígua.'
            )
          );
          v_stage_id := null;
        elsif v_stage_kind in (
          'won'::public.stage_system_kind,
          'lost'::public.stage_system_kind,
          'visit_scheduled'::public.stage_system_kind,
          'attended'::public.stage_system_kind
        ) then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'stage',
              'message', 'Etapa final não pode ser importada.'
            )
          );
          v_stage_id := null;
        end if;
      end if;

      if v_seller is not null then
        v_field := 'seller';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_seller));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(profile.id order by profile.id))[1]
        into v_seller_matches, v_seller_id
        from public.profiles as profile
        where profile.active
          and (
            extensions.unaccent(
              pg_catalog.lower(pg_catalog.btrim(profile.full_name))
            ) = v_lookup_key
            or (
              profile.email is not null
              and extensions.unaccent(
                pg_catalog.lower(pg_catalog.btrim(profile.email))
              ) = v_lookup_key
            )
          );

        if v_seller_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'seller',
              'message', 'Vendedor não encontrado.'
            )
          );
          v_seller_id := null;
        elsif v_seller_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'seller',
              'message', 'Vendedor ambíguo.'
            )
          );
          v_seller_id := null;
        end if;
      end if;

      if v_source is not null then
        v_field := 'source';
        v_lookup_key := extensions.unaccent(pg_catalog.lower(v_source));
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(detail.id order by detail.id))[1],
          (pg_catalog.array_agg(detail.source_type order by detail.id))[1]
        into v_source_matches, v_source_id, v_source_type
        from public.source_details as detail
        where detail.active
          and extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(detail.label))
          ) = v_lookup_key;

        if v_source_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'source',
              'message', 'Origem não encontrada.'
            )
          );
          v_source_id := null;
          v_source_type := null;
        elsif v_source_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'source',
              'message', 'Origem ambígua.'
            )
          );
          v_source_id := null;
          v_source_type := null;
        end if;
      end if;

      if v_model is not null then
        v_field := 'model';
        v_lookup_key := extensions.unaccent(
          pg_catalog.lower(
            pg_catalog.btrim(
              pg_catalog.regexp_replace(v_model, '\s+', ' ', 'g')
            )
          )
        );
        select
          pg_catalog.count(*)::integer,
          (pg_catalog.array_agg(product.id order by product.id))[1]
        into v_model_matches, v_model_id
        from public.products as product
        where product.active
          and extensions.unaccent(
            pg_catalog.lower(
              pg_catalog.btrim(
                pg_catalog.regexp_replace(
                  pg_catalog.concat_ws(
                    ' ',
                    product.brand,
                    product.model,
                    nullif(pg_catalog.btrim(product.version), '')
                  ),
                  '\s+',
                  ' ',
                  'g'
                )
              )
            )
          ) = v_lookup_key;

        if v_model_matches = 0 then
          select
            pg_catalog.count(*)::integer,
            (pg_catalog.array_agg(product.id order by product.id))[1]
          into v_model_matches, v_model_id
          from public.products as product
          where product.active
            and extensions.unaccent(
              pg_catalog.lower(pg_catalog.btrim(product.model))
            ) = v_lookup_key;
        end if;

        if v_model_matches = 0 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'model',
              'message', 'Modelo não encontrado.'
            )
          );
          v_model_id := null;
        elsif v_model_matches > 1 then
          v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_row,
              'field', 'model',
              'message', 'Modelo ambíguo.'
            )
          );
          v_model_id := null;
        end if;
      end if;

      if v_match_count = 0 then
        v_field := 'phone';
        if v_seller_id is null then
          v_assignee_kind := 'none'::public.assignee_kind;
          v_assignee_user_id := null;
        else
          v_assignee_kind := 'user'::public.assignee_kind;
          v_assignee_user_id := v_seller_id;
        end if;

        insert into public.contacts (
          name,
          phone_e164,
          city,
          stage_id,
          assignee_kind,
          assignee_user_id,
          source_type,
          source_detail_id,
          model_interest_id,
          notes,
          imported_at
        )
        values (
          v_name,
          v_phone,
          v_city,
          v_stage_id,
          v_assignee_kind,
          v_assignee_user_id,
          v_source_type,
          v_source_id,
          v_model_id,
          v_notes,
          pg_catalog.now()
        )
        returning id into v_contact_id;
      else
        select contact.*
        into v_contact
        from public.contacts as contact
        where contact.id = v_contact_id
        for update;

        select stage.phase, stage.system_kind
        into v_existing_stage_phase, v_existing_stage_kind
        from public.pipeline_stages as stage
        where stage.id = v_contact.stage_id;

        v_assignee_kind := v_contact.assignee_kind;
        v_assignee_user_id := v_contact.assignee_user_id;
        if v_contact.assignee_kind = 'none' and v_seller_id is not null then
          v_assignee_kind := 'user'::public.assignee_kind;
          v_assignee_user_id := v_seller_id;
        end if;

        v_new_notes := v_contact.notes;
        if v_notes is not null
          and (
            v_contact.notes is not distinct from v_notes
            or pg_catalog.strpos(
              coalesce(v_contact.notes, '') || E'\n\n',
              'Importado do uCars: ' || v_notes || E'\n\n'
            ) > 0
          )
        then
          v_notes := null;
        end if;
        if v_notes is not null then
          if nullif(pg_catalog.btrim(v_contact.notes), '') is null then
            v_new_notes := 'Importado do uCars: ' || v_notes;
          else
            v_new_notes :=
              v_contact.notes || E'\n\nImportado do uCars: ' || v_notes;
          end if;
          if pg_catalog.char_length(v_new_notes) > 4000 then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'notes',
                'message', 'Observações passariam de 4000 caracteres.'
              )
            );
            v_new_notes := v_contact.notes;
          end if;
        end if;

        v_field := 'row';
        update public.contacts as contact
        set name = case
              when nullif(pg_catalog.btrim(contact.name), '') is null
                then coalesce(v_name, contact.name)
              else contact.name
            end,
            city = case
              when nullif(pg_catalog.btrim(contact.city), '') is null
                then coalesce(v_city, contact.city)
              else contact.city
            end,
            model_interest_id = coalesce(
              contact.model_interest_id,
              v_model_id
            ),
            source_type = case
              when contact.source_type is null
                and contact.source_detail_id is null
                then coalesce(v_source_type, contact.source_type)
              else contact.source_type
            end,
            source_detail_id = case
              when contact.source_type is null
                and contact.source_detail_id is null
                then coalesce(v_source_id, contact.source_detail_id)
              else contact.source_detail_id
            end,
            stage_id = case
              when contact.stage_id is null
                or (
                  v_existing_stage_phase = 'presales'::public.pipeline_phase
                  and v_existing_stage_kind in (
                    'new_lead'::public.stage_system_kind,
                    'ai_handling'::public.stage_system_kind
                  )
                )
                then coalesce(v_stage_id, contact.stage_id)
              else contact.stage_id
            end,
            assignee_kind = v_assignee_kind,
            assignee_user_id = v_assignee_user_id,
            notes = v_new_notes,
            imported_at = pg_catalog.now()
        where contact.id = v_contact_id;
      end if;

      if v_tags is not null
        and pg_catalog.jsonb_typeof(v_tags) not in ('array', 'null')
      then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'tags',
            'message', 'Etiquetas inválidas.'
          )
        );
      elsif pg_catalog.jsonb_typeof(v_tags) = 'array' then
        for v_tag_item in
          select tag.value
          from pg_catalog.jsonb_array_elements(v_tags) as tag(value)
        loop
          v_field := 'tags';
          if pg_catalog.jsonb_typeof(v_tag_item) <> 'string' then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'tags',
                'message', 'Etiquetas inválidas.'
              )
            );
            continue;
          end if;

          v_tag_name := nullif(pg_catalog.btrim(v_tag_item #>> '{}'), '');
          if v_tag_name is null then
            continue;
          end if;

          v_lookup_key := extensions.unaccent(
            pg_catalog.lower(v_tag_name)
          );
          select
            pg_catalog.count(*)::integer,
            (pg_catalog.array_agg(tag.id order by tag.id))[1]
          into v_tag_matches, v_tag_id
          from public.tags as tag
          where extensions.unaccent(
            pg_catalog.lower(pg_catalog.btrim(tag.name))
          ) = v_lookup_key;

          if v_tag_matches > 1 then
            v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
              pg_catalog.jsonb_build_object(
                'row', v_row,
                'field', 'tags',
                'message', 'Etiqueta ambígua.'
              )
            );
            continue;
          end if;

          if v_tag_matches = 0 then
            insert into public.tags (name)
            values (v_tag_name)
            on conflict do nothing
            returning id into v_tag_id;

            if v_tag_id is null then
              select tag.id
              into v_tag_id
              from public.tags as tag
              where extensions.unaccent(
                pg_catalog.lower(pg_catalog.btrim(tag.name))
              ) = v_lookup_key
              order by tag.id
              limit 1;
            end if;
          end if;

          if v_tag_id is not null then
            insert into public.contact_tags (contact_id, tag_id)
            values (v_contact_id, v_tag_id)
            on conflict do nothing;
          end if;
        end loop;
      end if;

      v_errors := v_errors || v_row_errors;
      if v_match_count = 0 then
        v_created := v_created + 1;
      else
        v_updated := v_updated + 1;
      end if;
    exception
      when others then
        v_errors := v_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', coalesce(v_field, 'row'),
            'message', 'Não foi possível importar esta linha.'
          )
        );
    end;
  end loop;

  perform pg_catalog.set_config(
    'app.actor_kind',
    coalesce(v_previous_actor_kind, ''),
    true
  );

  return pg_catalog.jsonb_build_object(
    'created', v_created,
    'updated', v_updated,
    'errors', v_errors
  );
end;
$$;

create or replace function public.set_round_robin_pool(p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_count integer;
  valid_count integer;
begin
  if not (
    public.has_permission('ai.configure')
    or public.has_permission('users.manage')
  ) then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to configure the round-robin pool';
  end if;

  -- Under READ COMMITTED, this lock makes the later profile UPDATE see the prior save.
  perform 1
  from public.round_robin_state
  where id = 1
  for update;

  if p_user_ids is null or pg_catalog.cardinality(p_user_ids) = 0 then
    raise exception using
      errcode = '22023',
      message = 'The round-robin pool must contain at least one user';
  end if;

  select pg_catalog.count(distinct selected.user_id)
  into selected_count
  from pg_catalog.unnest(p_user_ids) as selected(user_id);

  if selected_count <> pg_catalog.cardinality(p_user_ids) then
    raise exception using
      errcode = '22023',
      message = 'Round-robin users must be distinct';
  end if;

  select pg_catalog.count(*)
  into valid_count
  from public.profiles as profile
  where profile.id = any(p_user_ids)
    and profile.active
;

  if valid_count <> pg_catalog.cardinality(p_user_ids) then
    raise exception using
      errcode = '22023',
      message = 'Round-robin users must be active profiles';
  end if;

  update public.profiles as profile
  set rr_enabled = selected.user_id is not null,
      rr_order = selected.position
  from (
    select
      candidate.id,
      pool.user_id,
      pool.ordinality::integer as position
    from public.profiles as candidate
    left join pg_catalog.unnest(p_user_ids) with ordinality
      as pool(user_id, ordinality)
      on pool.user_id = candidate.id
  ) as selected
  where profile.id = selected.id
    and (profile.rr_enabled, profile.rr_order)
      is distinct from (selected.user_id is not null, selected.position);

  update public.ai_settings
  set updated_at = pg_catalog.now()
  where id = 1;
end;
$$;

create or replace function public.save_product_seller_notes(p_notes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  note_value jsonb;
  note_product_id uuid;
  note_text text;
  staff_role text;
begin
  staff_role := public.current_role_key();
  if staff_role is null then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to save product seller notes';
  end if;

  if pg_catalog.jsonb_typeof(p_notes) is distinct from 'array' then
    raise exception using
      errcode = '22023',
      message = 'Product seller notes must be an array';
  end if;

  for note_value in
    select item.value
    from pg_catalog.jsonb_array_elements(p_notes) as item(value)
  loop
    if pg_catalog.jsonb_typeof(note_value) is distinct from 'object'
      or (
        select pg_catalog.count(*)
        from pg_catalog.jsonb_object_keys(note_value)
      ) <> 2
      or not (note_value ?& array['product_id', 'notes'])
      or pg_catalog.jsonb_typeof(note_value -> 'product_id')
        is distinct from 'string'
      or pg_catalog.jsonb_typeof(note_value -> 'notes')
        is distinct from 'string'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid product seller note';
    end if;

    begin
      note_product_id := (note_value ->> 'product_id')::uuid;
    exception
      when invalid_text_representation then
        raise exception using
          errcode = '22023',
          message = 'Invalid product id';
    end;

    note_text := note_value ->> 'notes';

    if pg_catalog.char_length(note_text) > 1500 then
      raise exception using
        errcode = '22023',
        message = 'Product seller notes are limited to 1500 characters';
    end if;

    note_text := pg_catalog.btrim(note_text, E' \t\r\n');

    if not exists (
      select 1
      from public.products as product
      where product.id = note_product_id
    ) then
      raise exception using
        errcode = '22023',
        message = 'Unknown product';
    end if;

    if note_text = '' then
      delete from public.product_seller_notes
      where product_id = note_product_id;
    else
      insert into public.product_seller_notes (
        product_id,
        notes,
        updated_by
      )
      values (
        note_product_id,
        note_text,
        auth.uid()
      )
      on conflict (product_id) do update
      set notes = excluded.notes,
          updated_by = excluded.updated_by,
          updated_at = pg_catalog.now();
    end if;
  end loop;
end;
$$;

drop policy product_seller_notes_select_active_staff
on public.product_seller_notes;
create policy product_seller_notes_select_active_staff
on public.product_seller_notes
for select
to authenticated
using (public.current_role_key() is not null);
