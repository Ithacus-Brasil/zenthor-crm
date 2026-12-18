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

Migration-seeded rows match by their natural key and keep the target ID:

| Table | Match key |
| --- | --- |
| `store_settings` | `id` singleton |
| `opening_hours` | `weekday` |
| `app_settings` | `id` singleton |
| `pipeline_stages` | `system_kind` when non-null; otherwise `id` |
| `lost_reasons` | `system_kind` when non-null; otherwise `id` |
| `source_details` | `(source_type, label)` |
| `automation_messages` | `code` |
| `ai_settings` | `id` singleton |
| `ai_rules` | `system_key` when non-null; editable rules match by ID |
| `ai_faqs` | ID |

Other rows match by primary key. Foreign keys among copied tables are remapped,
including product/variant/media relationships and quick-reply media IDs.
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
