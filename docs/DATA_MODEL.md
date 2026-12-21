# Data model — Zenthor EV CRM

Postgres (Supabase). All tables in schema `public` unless noted, `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()`, `updated_at` maintained by trigger. Timestamps are `timestamptz`; "day" logic uses `America/Sao_Paulo`. Changes only through `supabase/migrations`.

Legend: **PK** primary key · **FK** foreign key · **U** unique.

## 1. Identity, roles and permissions (brief §6)

| Table | Columns | Notes |
|---|---|---|
| `roles` | `key text PK` (`seller`, `manager`, `admin`), `name_pt`, `is_system bool` | Roles are data so configurable roles can be added later. |
| `permissions` | `key text PK`, `description` | e.g. `contacts.view_all`, `contacts.reassign`, `inventory.edit`, `prices.edit`, `settings.edit`, `users.manage`, `whatsapp.manage`, `ai.configure`, `targets.edit`, `templates.edit`, `dashboard.view_all`, `stages.edit`, `costs.manage` (admin). |
| `role_permissions` | `role_key FK`, `permission_key FK`, PK(both) | Seeded per the role table in §6. |
| `profiles` | `id uuid PK FK auth.users`, `full_name`, `email`, `role_key FK roles`, `active bool`, `phone`, `rr_enabled bool` (takes part in round-robin), `rr_order int` | One row per CRM user. |

Helper SQL functions (`security definer`, `stable`, `search_path` pinned):
- `current_role_key()` → role of `auth.uid()`.
- `has_permission(p text)` → bool.
- `can_see_contact(contact_id uuid)` → `has_permission('contacts.view_all') OR assignee_user_id = auth.uid() OR assignee_user_id IS NULL`.

The AI pseudo-assignee (AI-43) is **not** a user: `contacts.assignee_kind = 'ai'` with `assignee_user_id = null`. Sellers see AI-handled leads as "unassigned" ones (they are visible to everyone, per "own + unassigned").

## 2. Store settings (SET-01, AI-30, MSG-11)

| Table | Columns |
|---|---|
| `store_settings` (singleton, `id = 1`) | `store_name`, `legal_name`, `address`, `map_link`, `phone`, `timezone default 'America/Sao_Paulo'` |
| `opening_hours` | `weekday smallint 0–6 U`, `opens_at time`, `closes_at time`, `closed bool` |
| `holidays` | `date date U`, `label` |
| `app_settings` (singleton) | `auto_lost_days int default 7`, `automations_enabled bool`, `read_receipts_enabled bool default false`, `ai_debounce_seconds int default 8` |
| `monthly_targets` | `id uuid PK`, `month date U` (1st day), `sales_target int >= 0`, `revenue_target numeric(12,2) null >= 0`, `updated_by FK profiles null default auth.uid()`, timestamps (DASH-05); active roles can read and `targets.edit` is required to insert or update. Changes are audit logged. |
| `cost_settings` (singleton, `id = 1`) | `usd_brl_rate numeric(8,4) > 0 default 5.40`, `ai_budget_usd numeric(10,2) > 0 default 30`, `budget_alert_month date null` (first day of the last alerted store-local month), `updated_by FK profiles null`, timestamps | `costs.manage` (admin) is required for reads and writes. Updates are audit logged. The default exchange rate is a placeholder. |
| `fixed_costs` | `id uuid PK`, `name` (trimmed length 1–80), `amount numeric(12,2) >= 0`, `currency` (`BRL`/`USD`), `sort_order`, timestamps | `costs.manage` (admin) is required for CRUD; changes are audit logged. |

## 3. Inventory (INV-01…05)

| Table | Columns | Notes |
|---|---|---|
| `products` | `brand`, `model`, `version`, `year smallint`, `power_w`, `top_speed_kmh`, `range_km`, `battery_voltage_v numeric(6,1)`, `battery_capacity_ah numeric(6,1)`, `battery_type`, `battery_removable bool`, `wheel_size`, `brakes`, `dashboard`, `included_items text[]`, `description`, `video_url`, `price numeric(12,2)`, `default_payment_condition text`, `active bool`, `position int` | INV-01. One row per model (ZTR, ZTX, ZWS…). Unique by brand/model/version, treating null versions as equal. |
| `product_variants` | `product_id FK`, `color`, `color_hex`, `quantity int check (>=0)` | INV-02. Colors are unique case-insensitively per product; `(id, product_id)` supports the media ownership FK. |
| `product_media` | `product_id FK`, `variant_id FK null`, `storage_path text unique`, `mime`, `kind` (`image`/`video`), `position` | INV-03. Null variant = model-level media; variant must belong to the same product. The private `inventory` bucket uses `products/{product_id}/{uuid}.{ext}` paths and one-hour signed URLs. MIME types: `image/jpeg`, `image/png`, `image/webp`, `video/mp4`; images max 10 MB, video max 50 MB. |
| `stock_movements` | `id bigint identity`, `variant_id FK`, `before int`, `after int`, `delta int generated as (after - before)`, `reason` (`manual`, `sale`, `sale_reverted`, `initial`), `actor_id FK profiles null`, `sale_id FK sales null`, `note`, `created_at` | INV-05. Written by trigger on `product_variants.quantity` change (actor from `auth.uid()`). `sale_id` is added in T3.1; `delta` is generated from `after - before`. |

Trigger `enqueue_back_in_stock`: when `quantity` goes `0 → >0`, enqueue `jobs(type='inventory.back_in_stock')` (created in T2.1; LIST-03). Sale functions tag stock movements through the transaction-local `app.stock_reason` setting (D-24).

## 4. Contacts and pipeline (CONT-*, PIPE-*)

| Table | Columns | Notes |
|---|---|---|
| `source_details` | `source_type` enum `seeds/nets/spears`, `label`, `active`, U(type,label), U(id,type) | Seeded: Nets → Meta Ads, Instagram, Mercado Livre, Site, WhatsApp direto; Seeds → Indicação de cliente, Indicação de amigo; Spears → Prospecção ativa. `(id, source_type)` supports the contacts composite source-detail FK. |
| `pipeline_stages` | `name`, `phase` enum `presales/sales`, `position`, `system_kind` enum null (`new_lead`, `ai_handling`, `qualified`, `negotiating`, `visit_scheduled`, `attended`, `won`, `lost`), `active` | PIPE-01. Code refers to `system_kind`, never to names, so admins can rename/reorder and add custom stages; system stages cannot be deleted. |
| `lost_reasons` | `label`, `system_kind` null (`price`, `payment`, `bought_elsewhere`, `lives_far`, `stopped_responding`, `unavailable`, `just_browsing`, `other`), `recovery_delay_days int null`, `active`, `position` | PIPE-04, LIST-02, section 8 defaults. |
| `tags` | `name U`, `color` | SET-07. |
| `contacts` | `name text null`, `phone_e164 U` (E.164), `wa_jid U`, `city`, `status` enum `lead/customer`, `stage_id FK null` (null = outside the pipeline, D-13), `stage_entered_at`, `assignee_kind` enum `none/ai/user`, `assignee_user_id FK profiles null`, `source_type`, `source_detail_id`, `model_interest_id FK products null`, `in_goiania bool null`, `purchase_type` enum `own_use/resale/wholesale/rental` null, `payment_interest text[]` subset `pix/credit_card/financing/other` default `{}`, `color_interest text null` (max 60 chars), `usage` enum `work/leisure/both` null, `daily_distance_km int null` (0–1000), `lost_reason_id FK null`, `lost_comment`, `lost_at`, `lost_variant_id FK null`, `opt_out`, `opt_out_at`, `automations_paused`, `anonymized_at timestamptz null`, `qualification_incomplete`, `ad_referral jsonb`, `notes`, `first_inbound_at`, `first_response_at`, `last_inbound_at`, `last_outbound_at`, `handoff_at`, `handoff_reason` (fixed reason list), `handoff_question text null` (≤ 500 chars, only for `cannot_answer`), `handoff_alert_at`, `created_at`, `updated_at` | CONT-01/02/04. One row per person. AI qualification slots are structured values; anonymisation clears them and `handoff_question`. Source details use a composite `(source_detail_id, source_type)` FK; the assignee check requires a user ID exactly when `assignee_kind = 'user'`. Sellers see their own and unassigned (including AI-held) contacts. Indexes on `stage_id`, `assignee_user_id`, `lost_reason_id`, `city`, trigram on `name`. |
| `contact_tags` | `contact_id FK`, `tag_id FK`, `created_at`, PK(both) | Both foreign keys cascade on delete. |
| `activities` | `id bigint identity`, `contact_id FK`, `type` (`created`, `stage_changed`, `assigned`, `visit_scheduled`, `visit_attended`, `visit_no_show`, `visit_cancelled`, `task_created`, `task_done`, `won`, `lost`, `note`, `opt_out`, `ai_handoff`, `field_changed`), `payload jsonb`, `actor_kind` (`user/ai/system`), `actor_id FK profiles null`, `created_at` | CONT-05. System events are written by DB triggers; users may insert notes. Insert-only for clients. |
| `sales` | `contact_id FK`, `product_id FK`, `variant_id FK`, `value numeric(12,2)`, `seller_id FK profiles null`, `sold_at`, `reverted_at`, `created_at`, `updated_at` | PIPE-05, DASH-05. `(variant_id, product_id)` references the variant's `(id, product_id)` pair. Sale and reversal triggers adjust stock and link the resulting movement through `sale_id`. Supports repeat purchases. |

### Key DB functions (transactional, `security invoker` unless noted so RLS still applies)
- `move_contact_stage(contact, stage)` — guards: target `won`/`lost` must use the functions below.
- `mark_lost(contact, reason, comment, variant?)` — requires a reason (PIPE-04); schedules recovery task at `now() + recovery_delay_days` if set (LIST-02); cancels pending `scheduled_messages` and cadences.
- `mark_won(contact, product, variant, value)` — inserts `sales`, `quantity = quantity - 1` (error if 0), sets status `customer` (PIPE-05).
- `anonymize_contact(contact)` — security-definer admin action (`contacts.anonymize`) that clears identifying data, deletes conversation messages, and queues distinct media paths as `media.purge`; business aggregates remain.
- `schedule_visit(contact, starts_at, seller, product?, actor_kind)` / `reschedule_visit(visit, starts_at)` / `cancel_visit(visit)` / `mark_visit_attended(visit)` / `mark_visit_no_show(visit)` — VIS-01…03, MSG-01/02/04.
- `mark_notifications_read(p_ids uuid[] default null)` — marks the caller's unread notifications (all when IDs are null; security invoker).
- `pick_round_robin_seller()` — internal, locked round-robin selection; `ai_schedule_visit(...)` and `handoff_contact(...)` are service-role-only definer RPCs for AI scheduling and handoff.
- `update_automation_message(code, enabled, template, timing)` — `security definer`, requires `templates.edit`, validates supported automation templates and timing, rejects M6, and replans future scheduled rows while locking contact → visit → scheduled message.
- `assign_contact(contact, user)` (reassign, requires `contacts.reassign`), `handoff_contact(contact, summary, reason, qualification_complete)` (`security definer`, round-robin, AI-12).
- `dashboard_metrics(p_from, p_to)` — returns the date-bounded dashboard metrics contract; uses store-local calendar days, explicit seller scope, and invoker RLS (DASH-01…10). Seller `active_conversations` counts assigned leads with at least one inbound message timestamped by `coalesce(messages.wa_timestamp, messages.created_at)` in range, using conversations indexed by `contact_id` and message history indexed by `(conversation_id, created_at, seq)`.
- `crm_costs_summary(p_month date)` — security-invoker summary for the selected first-of-month date, using store-local month boundaries and requiring `costs.manage`. Returns live reply spend and distinct conversations, transcription spend and minutes, test-reply spend, total and unpriced AI calls, settings, and ordered fixed costs.
- `ai_usage_budget_alert()` — after-insert security-definer trigger on `ai_usage_events`; counts all purposes and modes, including test replies, and alerts active admins once per store-local month at 80% of the configured budget using `budget_alert_month`.

## 5. Conversations and messages (CHAT-*, NFR-03/04/05)

| Table | Columns | Notes |
|---|---|---|
| `channels` | `id`, `provider` (`baileys` default, later `meta_cloud`), `label`, `phone_e164`, `status` (`disconnected/qr_pending/connecting/connected/logged_out`), `account_type` (`business/personal`, nullable), `history_sync_progress` (nullable, 0–100), `history_sync_started_at`, `history_sync_completed_at`, `qr_code text null`, `qr_expires_at`, `last_connected_at`, `disconnected_since timestamptz null`, `last_error`, timestamps | One row per environment in v1. `disconnected_since` is set on a connected → non-connected transition and cleared on connection; it is not backfilled. Logout clears account type and history-sync state. Full rows require `whatsapp.manage`; the owner-rights `channels_public` view exposes only `id`, `label`, `provider`, `status`, and `last_connected_at` to active users, never the QR data. |
| `channel_auth_state` | `channel_id FK`, `key text`, `value jsonb`, `updated_at`, PK(channel_id,key) | Baileys creds/keys. RLS enabled without policies or grants to `anon`/`authenticated`; service role only. |
| `channel_connection_events` | `id bigint` identity PK, `channel_id FK cascade`, `kind` (`connected/reconnected/disconnected/logged_out`), `created_at` | Actual persisted status transitions only. RLS-enabled, readable only by `whatsapp.manage`; service role writes. A daily `pg_cron` job removes events older than 30 days. |
| `channel_commands` | `id`, `channel_id`, `command` (`connect`, `reconnect`, `logout`), `status` (`pending/processing/done/failed`), `requested_by`, `error`, `created_at`, `processed_at` | Users with `whatsapp.manage` can queue their own pending command; insert notifies `channel_commands`. |
| `conversations` | `id`, `channel_id FK restrict`, `contact_id FK cascade` U(channel,contact), `inbox` enum `sales/other` (CHAT-13), `unread_count int >= 0`, `last_message_at`, `last_message_preview`, `last_message_direction`, `ai_paused bool` (CHAT-12), `ai_summary text`, `ai_summary_at`, timestamps | Visibility inherited from contact via `can_see_contact`. Indexes (`inbox`, `last_message_at desc`) and (`contact_id`). Authenticated updates are limited to `inbox`, `ai_paused`, and `unread_count`. |
| `messages` | `id`, `conversation_id FK`, non-null `channel_id FK` derived from its conversation, `direction` (`in/out`), `sender_kind` (`contact/user/ai/automation/system`), `sender_user_id null`, `type` (`text/image/video/audio/document/location/sticker/reaction/unsupported`), `body text`, `caption`, `media_path`, `media_mime`, `media_size`, `media_status` (`none/pending/ready/failed`), `media_duration_s`, `location jsonb`, `transcript text` (AI-21), `provider_message_id` U(channel,provider-id), `client_id uuid U` (optimistic UI / idempotency), `status` (`queued/sending/sent/delivered/read/failed/received`), `error`, `attempts int`, `next_attempt_at`, `edited_at`, `edited_body_history jsonb`, `quoted_message_id FK null`, `ad_referral jsonb`, `source_media_id FK product_media null` (CHAT-08), `imported boolean not null default false` (history sync), `wa_timestamp`, `created_at`, `updated_at` | Index (`conversation_id`, `created_at desc`, `seq desc`) for NFR-11/12; partial index on `next_attempt_at` for queued sends; `pg_trgm` GIN on `body` for search (CHAT-03). Authenticated inserts are column-limited to an outgoing user message in a visible conversation; there are no authenticated update/delete grants. AI and business metrics must exclude imported history rows. |
| `quick_replies` | `id`, `shortcut U`, `title`, `body`, `kind` (`quick_reply/follow_up`), `media_ids uuid[]`, `active`, `position`, timestamps | Active users can read; `templates.edit` is required to write. CHAT-10, SET-06. Variables `{name}`, `{model}`, `{store_name}`. |

Triggers: before message insert, derive `channel_id` from the conversation and set timestamps; a supplied mismatching channel is rejected. After insert, update conversation preview/direction only for the newest message timestamp, update last-message times, and increment inbound unread count unless `app.message_import = 'on'` (T4.5 history sync). Contact inbound/outbound timestamps use greatest/coalesce semantics; `first_response_at` is set by the first outbound user or AI reply at or after the first inbound message only when WhatsApp accepts it (`sent`, `delivered`, or `read`), including a later status transition from `queued`, `sending`, or `failed`. These timestamp-only contact updates do not create `field_changed` activities. `NOTIFY outbound` fires for queued inserts and transitions to `queued`. Inbound cadence stopping remains MSG-10.

Inbound processing: `ingest_inbound_message(channel_id, message, p_import = false)` is service-role-only and transactionally matches contacts by WhatsApp JID then phone, creates live leads in `Novo lead` with source `WhatsApp direto` by default, and upserts the conversation/message idempotently. After anonymisation clears the JID and phone, a new inbound from that number creates a fresh lead. History imports set `imported = true`, leave new contacts outside the pipeline with no source, never change an existing stage, and do not download historical media (`media_status = 'failed'`, `error = 'history'`). Imported rows do not increment unread counts or populate first-response metrics; conversation/contact last-message fields only advance to newer timestamps. `apply_history_contacts` fills missing names and `apply_history_unread` restores unread counts only for conversations without live messages; both are service-role-only. AI and business metrics must ignore imported rows. Messages received from another linked device are stored as `out`/`user` with a null user ID. Phone-less LIDs remain valid contacts. The opaque provider media reference is kept in the service-role `media.download` job payload, not the message row. `apply_message_status(channel_id, provider_message_id, status)` is service-role-only and applies monotonic `sent → delivered → read` upgrades without changing `failed` or `received` messages.

Outbound processing: `claim_outbound_messages` atomically claims due `out`/`queued` messages in creation order, increments `attempts`, and assigns `provider_message_id = '3EB0' || upper(left(sha256(id), 20))` before the provider call. The sender claims only while connected, preserves order within each conversation, and runs at most four conversations concurrently. `requeue_stale_sending` returns old `sending` rows to `queued` without changing their provider ID, so an ambiguous retry uses the same WhatsApp message ID. `quoted_provider_message_id` preserves unresolved reply/reaction targets until their messages arrive. Successful sends become `sent` unless a receipt already advanced them to `delivered` or `read`; retry delays are 5 seconds, 30 seconds, 2 minutes, and 10 minutes, then the fifth failed attempt becomes `failed`. Human messages have no pacing. AI and automation messages use composing presence for 40 ms per character clamped to 1.5–8 seconds, then pause; paced sends are at least 3 seconds plus 0–1.5 seconds jitter apart per conversation and at least 1 second apart globally. AI/automation messages to `opt_out = true` contacts fail without sending; human messages remain allowed. Only text is supported in T4.6; other types fail as `unsupported_type`, and sender kinds outside `user`, `ai`, and `automation` fail as `unsupported_sender`.

Storage buckets: `media` (private, 50 MiB limit, unrestricted MIME types; path `<conversation_id>/<message_id>.<ext>`) and `inventory` (private). Authenticated media reads and inserts require visibility of the conversation named by the first path folder; authenticated update/delete are not permitted. The worker uploads media with the service role.

## 6. Visits, tasks, automation (VIS-*, TASK-*, MSG-*)

| Table | Columns | Notes |
|---|---|---|
| `visits` | `id`, `contact_id FK`, `seller_id FK profiles`, `product_id FK null`, `starts_at`, `duration_min default 60` (15–240), `status default scheduled` (`scheduled/attended/no_show/cancelled/rescheduled`), `rescheduled_to FK visits null`, `created_by_kind` (`user/ai`), `created_by FK null`, `notes`, `send_reminder_m6 default false` (deprecated, forced false), `cancel_reason`, timestamps | One scheduled visit per contact. Authenticated reads use `can_see_contact`; writes are only through visit RPCs. Calendar (VIS-04) is a query on this table. The M6 field and visit RPC parameters remain deprecated and ignored for compatibility. |
| `tasks` | `id`, `title`, `type` (`call/whatsapp/visit/other`), `contact_id FK null`, `assignee_id FK profiles`, `due_at`, `priority default normal` (`low/normal/high`), `status default open` (`open/done/cancelled`), `suggested_message text null`, `origin default manual` (`manual/post_visit/no_show/cadence/recovery/back_in_stock/reschedule`), `visit_id FK null`, `cadence_run_id uuid null`, `variant_id FK product_variants null (on delete set null)`, `dedupe_key text U null`, `completed_at`, timestamps | TASK-01…03. `dedupe_key` makes scheduler-generated tasks idempotent. Contact-linked creation/completion writes `task_created`/`task_done` activities; status transitions set or clear `completed_at`. Suggested messages resolve through the shared quick-reply variables and complete the task only after a successful assisted send. |
| `automation_messages` | `code PK` (enum `M5`…`M11`; `M6` value retained deprecated), `name_pt`, `enabled bool`, `template text`, `timing jsonb` (e.g. M5 `{"at":"08:00"}`, M7 `{"days_after":1}`, M10 `{"at":"10:00"}`, M11 `{}`), `send_mode` (`automatic` for M5, `assisted` for others), `updated_by` | SET-05, MSG-17. T6.1 seeds M5 enabled; the M6 row was removed by D-95. T9.2 seeds enabled, assisted M10 "Retomada de perdido" and M11 "Volta ao estoque". `update_automation_message` rejects M6 and validates M10/M11 timing and the shared template-variable whitelist. Templates allow `{name}`, `{model}`, `{store_name}`, `{time}`. |
| `cadences` | `key U` (`negotiation`), `name_pt`, `enabled`, `steps jsonb` (`[{"days":1},{"days":3},{"days":7}]`), `template_ids uuid[]` | Section 8 default 1/3/7 days. |
| `cadence_runs` | `contact_id FK`, `anchor_at`, `status` (`active/stopped/completed/lost`), `stop_reason`, `last_step`, `total_steps`, `last_step_at`, `lost_at` | One active run per contact, unique `(contact_id, anchor_at)`. Created and advanced only by `process_follow_ups(p_now)` (service role, called each worker tick); step tasks link via `tasks.cadence_run_id` with `dedupe_key cadence:<run>:<k>`. Stopped by the `contacts` trigger on reply (MSG-10), pause or opt-out; after the last step + `auto_lost_days` → `apply_mark_lost(stopped_responding, actor system)` (MSG-13). See D-58. |
| `scheduled_messages` | `id`, `contact_id FK`, `conversation_id FK null`, `visit_id FK null`, `code` (`M6` enum value deprecated), `scheduled_for`, `status default scheduled` (`scheduled/sent/skipped/cancelled/failed`), `skip_reason`, `message_id FK null`, timestamps | One scheduled row per visit/code while status is `scheduled`. M5 is the only automatic visit confirmation; pending M6 rows are cancelled with `skip_reason = m6_removed`. Rules are re-checked at send time. T7.1 skip reasons include `visit_not_scheduled`, `expired`, `automations_disabled`, `template_disabled`, `opt_out`, `automations_paused`, `other_inbox`, `lead_messaged_today`, `outside_opening_hours`, `daily_cap`, `min_gap`, and `no_channel`; retryable deferrals keep status `scheduled`, move `scheduled_for`, and use `deferred:outside_opening_hours`, `deferred:min_gap`, or `deferred:channel_offline`. |
| `notifications` | `id`, `user_id FK`, `type` (`handoff`, `handoff_unassigned`, `workshop`, `handoff_no_reply`, `back_in_stock`, `whatsapp_down`, `worker_down`, `task_due`, `visit_today`, `ai_budget`), `title` (1–200 chars), `body` (default `''`, max 500 chars), `link` (nullable, root-relative, max 500 chars), `contact_id FK null`, `available_at`, `created_at`, `read_at` | Indexed by `(user_id, available_at desc)`. Realtime; users select their own rows only after `available_at`, and may update only `read_at`; inserts/deletes are service-role-only. `ai_budget` links to `/painel`; infrastructure outage notices link to `/ajustes/sistema` or `/ajustes/whatsapp`. |

`process_recovery(p_now)` creates M10 tasks for lost contacts whose `recovery_date` is today through seven days earlier in the store timezone. `process_back_in_stock(p_variant_id, p_job_id)` creates one M11 task per eligible assigned contact when its variant has positive stock; it substitutes the model label at task creation and notifies assignees plus active managers/admins for unassigned matches. Both functions are security-definer worker entry points.

## 7. Lists (LIST-*)

| Table | Columns |
|---|---|
| `saved_lists` | `id uuid PK`, `name` (trimmed, 1–80 chars), `owner_id FK` (defaults to `auth.uid()`), `shared bool`, `filters jsonb`, timestamps |

Saved-list filters accept optional arrays `lost_reason_ids`, `product_ids`, `source_detail_ids`, and `tag_ids` (UUIDs); `stage_ids` (UUIDs or `none` for contacts outside the pipeline); `cities` (text[]); `source_types` (`seeds`, `nets`, `spears`); and `assignee_ids` (UUIDs, `none`, or `ai`). `date_field` is `lost_at`, `created_at`, or `last_inbound_at` and must pair with either `relative_days` (1–3650) or inclusive `from`/`to` `YYYY-MM-DD` dates, not both. Relative dates compare against `now() - make_interval(days => n)`; explicit dates use São Paulo calendar-day boundaries, and null date values never match.

Lists are evaluated live by SQL function `list_contacts(p_filters jsonb)` (`security invoker` → contact RLS applies) and **always exclude `opt_out = true`** (MSG-14, LIST-04). Owners can share only with `contacts.view_all`; shared lists remain dynamically evaluated under each viewer's contact RLS.

## 8. AI (AI-*)

| Table | Columns | Notes |
|---|---|---|
| `ai_settings` (singleton, `id = 1`) | `enabled bool default false`, `handoff_on_qualified bool default true`, `handoff_on_visit_scheduled bool default true`, `handoff_notes text default '' ≤ 1000`, `workshop_user_id FK profiles null` (active role must have `contacts.view_all`), `handoff_alert_minutes int default 10 (1..240)`, `payment_methods sale_payment_method[] default all four (cardinality ≥ 1)`, `payment_condition text (seed) ≤ 500`, `max_installments smallint null (1..36)`, `can_state_prices bool default false`, `visit_cities text[] default ['Goiânia'] (max 30, 1..60 chars each; fixed for SQL visit flows)`, `updated_at`, `updated_by FK profiles null` | AI-30–AI-42. Fixed prompt rules and the 300-character message limit live in code; store details and hours come from `store_settings`/`opening_hours` (AI-30, shared with SET-01). |
| `ai_faqs` | `id uuid`, `question text`, `answer text default ''`, `enabled bool default false`, `position int`, timestamps | An enabled FAQ must have a nonblank answer; seeded questions have blank answers. |
| `product_seller_notes` | `product_id` PK/FK `products` (`ON DELETE CASCADE`), `notes text` (trimmed 1–1500 nonblank characters), `updated_by` FK `profiles` (`ON DELETE SET NULL`), timestamps | Separate from catalog-copy tables; active sellers, managers, and admins can SELECT, service role has full access, and direct authenticated writes are denied. The `/ia/diferenciais` page remains admin-only; the product page also provides a per-model editor. |
| `round_robin_state` (singleton, `id = 1`) | `last_user_id FK profiles null`, `updated_at` | SET-08, AI-12; service role only. |
| `ai_turns` | `conversation_id FK null`, `test_session_id uuid null`, `mode` (`live/test`), `input jsonb` (system prompt and messages snapshot), `output jsonb` (messages and dropped content), `tool_calls jsonb`, `handoff jsonb null`, `model`, `prompt_tokens`, `cached_prompt_tokens`, `completion_tokens`, `latency_ms`, `rounds`, `error`, `created_at` | AI-41. |
| `ai_usage_events` | `id bigint`, `created_at`, `purpose` (`reply/transcription_auto/transcription_on_demand/test_reply`), `mode` (`live/test`), `model`, `input_tokens`, `cached_input_tokens`, `output_tokens`, `audio_seconds numeric(10,3)`, `cost_usd numeric(12,6)`, `price_version`, nullable `conversation_id`/`user_id` FKs, `ai_turn_id uuid` soft reference (usage may be written before the turn row exists), `latency_ms`, `error` | Append-only usage and cost record for every provider call (D-39); service role can select/insert, not update/delete. Inserts trigger the once-per-month 80% budget alert. |

`ai_log_summary(p_since)` returns monthly turn and usage totals through a security-invoker RPC; RLS applies, so users without `ai.configure` see zero totals.

`ai_mark_qualified(p_conversation_id uuid)` is a service-role-only RPC that moves its contact to the active `qualified` stage only from outside the pipeline or an earlier presales stage. `private.move_contact_to_qualified(p_contact_id uuid)` records the stage change as an AI actor. `handoff_contact(...)` uses that helper for `qualified` handoffs while preserving seller assignment and notifications; other reasons keep their existing sales-stage transition.

`save_product_seller_notes(p_notes jsonb)` is available to active sellers, managers, and admins, upserts only submitted products with the authenticated updater, trims surrounding spaces, tabs, carriage returns, and line breaks, and deletes a product's note when the submitted text is blank after trimming. Partial saves leave other products' notes unchanged. The AI prompt includes notes only for products present in its available-inventory context and instructs the model not to quote or repeat them.

## 9. Infrastructure tables

| Table | Columns |
|---|---|
| `jobs` | `id uuid`, `type`, `payload jsonb`, `run_at`, `status` (`pending/running/done/failed`), `attempts`, `max_attempts`, `last_error`, `idempotency_key U null`, `locked_at`, `locked_by`, `created_at`, `updated_at` |
| `worker_heartbeats` | `worker_id PK`, `app_env`, `started_at`, `last_beat_at`, `has_lock`, `queue_depth`, `loop_lag_ms`, `channel_status null`, `details jsonb` |
| `system_alerts` | `kind text PK` (`whatsapp_down/worker_down`), `active_since`, `notified_at`, `resolved_at`, `updated_at` |
| `audit_log` | `table_name`, `record_id`, `action`, `old jsonb`, `new jsonb`, `actor_id`, `created_at` (NFR-23) |

`jobs` is created in T2.1 for the inventory restock hook and has a partial index on `run_at` for pending jobs. `claim_jobs` atomically claims due jobs of registered types; `complete_job` marks success; `fail_job` retries with a caller-supplied delay or marks the job failed at `max_attempts`; `requeue_stale_jobs` returns running jobs to pending; and `enqueue_job` deduplicates by idempotency key. Inserts and updates setting a job to pending notify the `jobs` channel. `media.purge` removes media-bucket paths in batches of 100; 404s succeed and other Storage failures are retried by the normal job runner.

`jobs` and `channel_auth_state` are service-role only. `worker_heartbeats` writes are service-role only; authenticated reads require `whatsapp.manage`. `system_alerts` is readable only with `whatsapp.manage` and has no authenticated write policy. `monitor_system_health(p_now default now())` evaluates WhatsApp and worker outages after five minutes without a heartbeat; any recent beat, including from a standby worker, prevents a worker-down alert. It locks each alert row and sends one in-app notification per active admin per outage and one on recovery. It is scheduled every minute as `zenthor-system-monitor` by `pg_cron`; no alert is sent for a never-connected channel or a fresh install without heartbeats. `system_status()` is a security-definer RPC with an explicit `whatsapp.manage` check; it returns workers, the channel, queue statistics, and alerts without granting clients access to `jobs`. Email notifications are deferred under D-74 until an email provider key is available.

## 10. RLS policies

Every table has RLS enabled. `anon` has no access to anything. Summary for the `authenticated` role:

| Table group | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| `contacts` | active role and (`contacts.view_all` or assigned to `auth.uid()` or unassigned) | insert: any active user (sellers' new contacts default to themselves); update: same visibility expression; changing assignment requires `contacts.reassign`, except claiming an unassigned contact; no direct authenticated delete (`anonymize_contact` and `delete_contact` are admin-only RPCs). |
| `conversations` | `can_see_contact(contact_id)` | Insert requires a visible contact; update also requires visibility and is column-limited to `inbox`, `ai_paused`, and `unread_count`. |
| `messages` | `can_see_conversation(conversation_id)` → parent contact visibility | Insert only `direction='out'`, `sender_kind='user'`, `sender_user_id = auth.uid()`, `status='queued'`, no provider id, zero attempts, and a visible conversation. Column-level insert grants exclude provider/status-processing fields; no authenticated update/delete. |
| `contact_tags`, `activities`, `visits`, `sales`, `scheduled_messages`, `cadence_runs` | via parent contact: `can_see_contact(contact_id)` | `visits` and `scheduled_messages` have no authenticated writes; visit lifecycle writes use RPCs. Existing insert/update rules for other listed tables remain unchanged. `activities` insert-only (no update/delete). |
| `tasks` | `has_permission('contacts.view_all') OR assignee_id = auth.uid()` | Authenticated inserts are manual tasks only, without system links or dedupe keys; the assignee must be self unless `contacts.reassign`, and any contact must be visible. Generated tasks come from definer RPCs. Update by assignee or `contacts.view_all`; no delete. |
| `products`, `product_variants`, `product_media` | `current_role_key() is not null` | `inventory.edit` (managers, admins); product price changes additionally require `prices.edit` (trigger). |
| `stock_movements` | `has_permission('inventory.edit')` | No authenticated write grant; written by a trigger (`security definer`). |
| `audit_log` | `has_permission('audit.view')` | Written only by triggers (`security definer`). |
| `jobs` | no client access | service role only; no authenticated or anon grants or policies. |
| Settings: `pipeline_stages`, `lost_reasons`, `tags`, `source_details`, `store_settings`, `opening_hours`, `holidays`, `app_settings` | all authenticated with an active role | `pipeline_stages`: `stages.edit`; `tags`: `templates.edit` (manager+); all other listed tables: `settings.edit` (admin). `app_settings` has no user insert/delete. |
| `cost_settings`, `fixed_costs` | `costs.manage` (admin) | `costs.manage`; cost settings cannot be deleted. |
| `quick_replies`, `automation_messages`, `cadences` | all authenticated with an active role | `templates.edit` (manager+); automation messages have no authenticated insert/delete or direct field updates; M5 updates use `update_automation_message`, which rejects M6 |
| `monthly_targets` | authenticated users with an active role | `targets.edit` (manager+) |
| `profiles` | all authenticated (names needed for assignee pickers) | own `full_name`/`phone`; everything else `users.manage` |
| `roles`, `permissions`, `role_permissions` | all authenticated | none (migrations only) |
| `channels` | `whatsapp.manage`; active users read status-only `channels_public` view | update requires `whatsapp.manage`; insert/delete service role only |
| `channel_connection_events` | `has_permission('whatsapp.manage')` | select only; service role writes; daily 30-day retention |
| `system_alerts` | `has_permission('whatsapp.manage')` | select only; no authenticated writes |
| `channel_commands` | `whatsapp.manage` | insert own pending command; no authenticated update |
| `channel_auth_state` | none | service role only; no policies or authenticated grants |
| `ai_settings`, `ai_faqs`, `ai_turns`, `ai_usage_events` | `ai.configure` (admin) | `ai.configure`; FAQ edits use an RPC |
| `product_seller_notes` | active authenticated `seller`, `manager`, or `admin` | active staff read; changes use the active-role-guarded RPC |
| `round_robin_state` | none | service role only |
| `saved_lists` | `owner_id = auth.uid() OR shared` | owner |
| `notifications` | `user_id = auth.uid()` | select own; update own (`read_at`) only; no authenticated insert/delete |

`delete_contact(uuid)` requires `contacts.delete`. It reverts unreverted sales through the existing sale-revert trigger, deletes tasks and AI turn content, removes the contact and its conversations, and queues collected message media for purge. Usage-cost events remain with their conversation and turn links cleared; existing contact and sale audit rows are removed, leaving one minimal contact deletion row.

Dashboard (DASH-10): metrics are SQL functions `security invoker`, so a seller automatically only aggregates rows they can see; additionally, seller-scoped functions filter to `seller_id = auth.uid()` when the caller lacks `dashboard.view_all`.

RLS is covered by pgTAP tests in `supabase/tests/` that impersonate each role (`set local role authenticated; set local request.jwt.claims …`).

## 11. Seed data (brief §8)

`supabase/seed.sql` and idempotent migrations (so staging/prod get defaults too): roles + permissions, pipeline stages (pt-BR labels), lost reasons with recovery delays (Preço/Forma de pagamento → 30, Parou de responder → 15, Só pesquisando → 45), opening hours (Mon–Fri 08–18, Sat 08–12, Sun closed), automation messages (M5 08:00, M7 next day; M6 removed by D-95), negotiation cadence (1/3/7 days), `auto_lost_days = 7`, source details, and AI settings defaulted off with fixed prompt rules, five blank FAQ answers, and Goiânia as the only visit city.
