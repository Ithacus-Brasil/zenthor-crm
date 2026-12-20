# Staging catalog and settings copy

`scripts/copy-catalog.mjs` is a one-way launch tool for copying catalog data and
selected settings from staging to production. It is deliberately not a general
database clone.

## Required environment

Set these variables in the shell running the script; do not put their values in
the command line, documentation, or chat:

- `SOURCE_DATABASE_URL`
- `TARGET_DATABASE_URL`
- `SOURCE_SUPABASE_URL`
- `SOURCE_SERVICE_ROLE_KEY`
- `TARGET_SUPABASE_URL`
- `TARGET_SERVICE_ROLE_KEY`

The service-role keys are full-access secrets. Use a secure environment or
secret manager and never commit or print them.

## Run

From the repository root, first review a dry run:

```sh
node scripts/copy-catalog.mjs
```

The default mode is read-only. It reports per-table inserts, updates, deletes,
skips, demo exclusions, and referenced Storage objects to copy. Review the plan
before running:

```sh
node scripts/copy-catalog.mjs --apply
```

The script refuses to proceed unless the source marker is `staging` and the
target marker is `production`. It never prints credentials or connection
strings. The source and target endpoints must be distinct.

## Scope and guarantees

Copied tables are exactly:

- Catalog: `products`, `product_variants`, `product_media`, `saved_files`.
- Settings: `store_settings`, `opening_hours`, `holidays`, `app_settings`,
  `pipeline_stages`, `lost_reasons`, `tags`, `source_details`, `quick_replies`,
  `automation_messages`, `ai_settings`, `ai_rules`, and `ai_faqs`.
- Storage objects referenced by `product_media` in `inventory` and by file
  records in `saved_files` in `files`.

Contacts, conversations, messages, deals/sales, tasks, visits, activities,
costs, targets, round-robin state, profiles/users, stock movements, and the
`media` bucket are not copied. Target-only rows are deleted only from
`ai_faqs` and editable `ai_rules` rows (`system_key is null`), so those lists
exactly mirror staging. If an allowlisted table has an `is_demo` column, source
rows with `is_demo = true` are excluded and counted.

Storage is handled first. An existing target object with the same size is
skipped; missing or different-size target objects are copied. If a referenced
source object is missing, `--apply` stops before catalog table writes. The
allowlisted database writes then run in one transaction.

Rows match by primary key first. If the source ID has no target match, the
script uses these unique constraints and indexes to adopt an existing target ID.
The list is derived from the current migrations and must be updated alongside
schema changes.

| Table                 | Unique constraints and indexes                                        |
| --------------------- | --------------------------------------------------------------------- |
| `products`            | Primary key `id`; `(brand, model, version)` with `NULLS NOT DISTINCT` |
| `product_variants`    | Primary key `id`; `(product_id, lower(color))`; `(id, product_id)`    |
| `product_media`       | Primary key `id`; `storage_path`                                      |
| `saved_files`         | Primary key `id`; non-null `storage_path`                             |
| `store_settings`      | Primary key `id` only                                                 |
| `opening_hours`       | Primary key `weekday` only                                            |
| `holidays`            | Primary key `id`; `date`                                              |
| `app_settings`        | Primary key `id` only                                                 |
| `pipeline_stages`     | Primary key `id`; non-null `system_kind`                              |
| `lost_reasons`        | Primary key `id`; non-null `system_kind`                              |
| `tags`                | Primary key `id`; `lower(name)`                                       |
| `source_details`      | Primary key `id`; `(source_type, label)`; `(id, source_type)`         |
| `quick_replies`       | Primary key `id`; `shortcut`                                          |
| `automation_messages` | Primary key `code` only                                               |
| `ai_settings`         | Primary key `id` only                                                 |
| `ai_rules`            | Primary key `id`; `system_key` when non-null                          |
| `ai_faqs`             | Primary key `id` only; `position` is not unique                       |

Unique keys containing a primary key, such as `product_variants (id,
product_id)` and `source_details (id, source_type)`, do not provide a separate
fallback match. The partial `quick_replies_active_position_idx` is non-unique;
no partial unique index applies to the copied tables. Nullable unique-key values
are ignored except for `products`, whose version key uses `NULLS NOT DISTINCT`.

Foreign keys among copied tables are remapped, including product/variant/media
relationships and quick-reply media IDs. Product IDs are remapped before
matching variants by product and lowercased color.
References to users are never copied. Incoming user IDs are used only when that
profile exists in the target; otherwise they become `null`. The existing
target `ai_settings.updated_by` is retained because its database trigger owns
that audit field on updates.

New product variants always start with `quantity = 0`; existing target
quantities are preserved. The same insert-zero/update-preserve rule is applied
to stock columns in the allowlist. `stock_movements` is never copied.

On/off columns protected from the staging value are
`app_settings.automations_enabled`, `automation_messages.enabled`,
`ai_settings.enabled`, `ai_settings.handoff_on_qualified`,
`ai_settings.handoff_on_human_request`,
`ai_settings.handoff_on_visit_scheduled`,
`ai_settings.handoff_on_discount_request`,
`ai_settings.handoff_on_price_question`, and `saved_files.ai_can_send`.
Existing target values are retained; newly inserted rows get `false`.
`ai_settings.can_state_prices` (“IA informa preços”) is copied from staging
as-is; it is currently off. FAQ and editable AI-rule `enabled` values are copied
from staging. System AI-rule rows retain their target `enabled` value; a new
system row starts disabled. The global AI settings switches remain protected.

The operation is idempotent: rerunning `--apply` skips unchanged table rows,
deletes no additional rows, and skips same-size Storage objects, reporting zero
inserts, updates, and deletes when no source or target data has changed.

## Initial staging catalog

The staging-only initial catalog seed adds the Zenthor models and FAQs with
variant quantities set to zero. It does not set prices or photos; the admin
controls those and subsequent stock levels. Confirm the database URL points to
staging, then run it from the repository root:

```sh
psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f scripts/staging/initial-catalog.sql
```

The seed checks `public.current_deployment_environment()` and refuses to run
unless it returns `staging`. It is idempotent and can be rerun safely.
