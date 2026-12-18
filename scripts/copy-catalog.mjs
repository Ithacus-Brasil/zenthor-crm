import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { pathToFileURL } from 'node:url';

import {
  COPY_TABLES,
  COPY_TABLE_SPECS,
  planCatalogCopy,
} from './catalog-copy-plan.mjs';

const REQUIRED_ENV = [
  'SOURCE_DATABASE_URL',
  'TARGET_DATABASE_URL',
  'SOURCE_SUPABASE_URL',
  'SOURCE_SERVICE_ROLE_KEY',
  'TARGET_SUPABASE_URL',
  'TARGET_SERVICE_ROLE_KEY',
];

const STORAGE_BUCKETS = ['inventory', 'files'];
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

class CopyError extends Error {}

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function getOptions(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    return { help: true, apply: false };
  }

  const unknown = argv.filter((argument) => argument !== '--apply');
  if (
    unknown.length > 0 ||
    argv.filter((argument) => argument === '--apply').length > 1
  ) {
    throw new CopyError('Usage: node scripts/copy-catalog.mjs [--apply]');
  }

  return { help: false, apply: argv.includes('--apply') };
}

function printHelp() {
  console.log(`Usage: node scripts/copy-catalog.mjs [--apply]

Default mode prints a dry-run plan. --apply copies referenced Storage objects
first, then writes the allowlisted catalog and settings tables in one transaction.

Required environment variables:
${REQUIRED_ENV.map((name) => `  ${name}`).join('\n')}`);
}

function validateSupabaseUrl(name, value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CopyError(
      `${name} must be a valid HTTPS URL; plain HTTP is allowed only for loopback hosts.`,
    );
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isLocalHttp =
    url.protocol === 'http:' && LOOPBACK_HOSTS.has(hostname);
  if (url.protocol !== 'https:' && !isLocalHttp) {
    throw new CopyError(
      `${name} must use HTTPS; plain HTTP is allowed only for localhost, 127.0.0.1, or ::1.`,
    );
  }
}

export function readEnvironment(env = process.env) {
  const missing = REQUIRED_ENV.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new CopyError(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }

  const environment = Object.fromEntries(
    REQUIRED_ENV.map((name) => [name, env[name]]),
  );

  validateSupabaseUrl(
    'SOURCE_SUPABASE_URL',
    environment.SOURCE_SUPABASE_URL,
  );
  validateSupabaseUrl(
    'TARGET_SUPABASE_URL',
    environment.TARGET_SUPABASE_URL,
  );

  if (
    environment.SOURCE_DATABASE_URL === environment.TARGET_DATABASE_URL ||
    environment.SOURCE_SUPABASE_URL.replace(/\/+$/, '') ===
      environment.TARGET_SUPABASE_URL.replace(/\/+$/, '')
  ) {
    throw new CopyError('Source and target endpoints must be different.');
  }

  return environment;
}

async function readMarker(queryable) {
  const { rows } = await queryable.query(
    'select name from public.deployment_environment where id = 1',
  );
  return rows[0]?.name ?? null;
}

async function requireMarkers(source, target) {
  const [sourceMarker, targetMarker] = await Promise.all([
    readMarker(source),
    readMarker(target),
  ]);

  if (sourceMarker !== 'staging') {
    throw new CopyError('Source database marker must be staging.');
  }
  if (targetMarker !== 'production') {
    throw new CopyError('Target database marker must be production.');
  }
}

async function readTableColumns(queryable, tableName) {
  const { rows } = await queryable.query(
    `select column_name, udt_name, is_generated, is_identity
     from information_schema.columns
     where table_schema = 'public'
       and table_name = $1
     order by ordinal_position`,
    [tableName],
  );
  if (rows.length === 0) {
    throw new CopyError(`Required table public.${tableName} is missing.`);
  }
  return rows;
}

async function readAllColumns(source, target) {
  const columnsByTable = new Map();
  for (const tableName of COPY_TABLES) {
    const [sourceColumns, targetColumns] = await Promise.all([
      readTableColumns(source, tableName),
      readTableColumns(target, tableName),
    ]);
    const signature = (columns) =>
      JSON.stringify(
        columns.map(({ column_name, udt_name, is_generated, is_identity }) => [
          column_name,
          udt_name,
          is_generated,
          is_identity,
        ]),
      );
    if (signature(sourceColumns) !== signature(targetColumns)) {
      throw new CopyError(
        `Source and target schemas differ for public.${tableName}.`,
      );
    }
    columnsByTable.set(tableName, sourceColumns);
  }
  return columnsByTable;
}

async function readTableRows(queryable, tableName, forUpdate = false) {
  const lock = forUpdate ? ' for update' : '';
  const { rows } = await queryable.query(
    `select * from public.${quoteIdentifier(tableName)}${lock}`,
  );
  return rows;
}

async function readRowsByTable(queryable, forUpdate = false) {
  const rowsByTable = {};
  for (const tableName of COPY_TABLES) {
    rowsByTable[tableName] = await readTableRows(
      queryable,
      tableName,
      forUpdate,
    );
  }
  return rowsByTable;
}

function sourceUserIds(sourceRowsByTable) {
  const userIds = new Set();
  for (const spec of COPY_TABLE_SPECS) {
    for (const row of sourceRowsByTable[spec.name] ?? []) {
      for (const column of spec.userReferenceColumns ?? []) {
        if (row[column] != null) userIds.add(String(row[column]));
      }
    }
  }
  return [...userIds];
}

async function readTargetProfileIds(queryable, sourceRowsByTable) {
  const userIds = sourceUserIds(sourceRowsByTable);
  if (userIds.length === 0) return new Set();
  const { rows } = await queryable.query(
    'select id from public.profiles where id = any($1::uuid[])',
    [userIds],
  );
  return new Set(rows.map((row) => String(row.id)));
}

function storageReferences(sourceRowsByTable) {
  const references = new Map();
  const addReference = (bucket, row, column, fallbackMimeType) => {
    const objectPath = row[column];
    if (!objectPath) return;
    if (
      objectPath.startsWith('/') ||
      objectPath.split('/').some((segment) => segment === '..')
    ) {
      throw new CopyError('A catalog row contains an invalid Storage path.');
    }
    const key = `${bucket}\u0000${objectPath}`;
    if (!references.has(key)) {
      references.set(key, {
        bucket,
        path: objectPath,
        fallbackMimeType,
      });
    }
  };

  for (const row of sourceRowsByTable.product_media ?? []) {
    if (row.is_demo !== true) {
      addReference('inventory', row, 'storage_path', row.mime);
    }
  }
  for (const row of sourceRowsByTable.saved_files ?? []) {
    if (row.is_demo !== true && row.kind === 'file') {
      addReference('files', row, 'storage_path', row.mime);
    }
  }
  return [...references.values()];
}

async function readStorageMetadata(queryable, bucket, paths) {
  if (paths.length === 0) return new Map();
  const { rows } = await queryable.query(
    `select
       name,
       metadata ->> 'size' as size,
       metadata ->> 'mimetype' as mime_type,
       metadata ->> 'cacheControl' as cache_control
     from storage.objects
     where bucket_id = $1
       and name = any($2::text[])`,
    [bucket, paths],
  );
  return new Map(
    rows.map((row) => [
      row.name,
      {
        size:
          row.size == null || !Number.isFinite(Number(row.size))
            ? null
            : Number(row.size),
        mimeType: row.mime_type,
        cacheControl: row.cache_control,
      },
    ]),
  );
}

async function buildStoragePlan(source, target, references) {
  const objects = [];
  for (const bucket of STORAGE_BUCKETS) {
    const bucketReferences = references.filter(
      (reference) => reference.bucket === bucket,
    );
    const paths = bucketReferences.map((reference) => reference.path);
    const [sourceMetadata, targetMetadata] = await Promise.all([
      readStorageMetadata(source, bucket, paths),
      readStorageMetadata(target, bucket, paths),
    ]);

    for (const reference of bucketReferences) {
      const sourceObject = sourceMetadata.get(reference.path);
      const targetObject = targetMetadata.get(reference.path);
      if (!sourceObject) {
        objects.push({ ...reference, status: 'missing-source' });
        continue;
      }

      const sameSize =
        sourceObject.size !== null &&
        targetObject != null &&
        targetObject.size !== null &&
        sourceObject.size === targetObject.size;
      objects.push({
        ...reference,
        ...sourceObject,
        status: sameSize ? 'skip-same-size' : 'copy',
      });
    }
  }
  return objects;
}

function printPlan(plans, objects, mode) {
  console.log(`Mode: ${mode}`);
  for (const plan of plans) {
    const { insert, update, skip, delete: deleteCount, demoExcluded } =
      plan.counts;
    console.log(
      `${plan.name}: insert=${insert} update=${update} delete=${deleteCount} skip=${skip} demo_excluded=${demoExcluded}`,
    );
  }

  if (objects === null) return;

  const copies = objects.filter((object) => object.status === 'copy');
  const skippedObjects = objects.filter(
    (object) => object.status === 'skip-same-size',
  );
  const missingObjects = objects.filter(
    (object) => object.status === 'missing-source',
  );
  console.log(
    `Storage: copy=${copies.length} skip_same_size=${skippedObjects.length} missing_source=${missingObjects.length}`,
  );
  for (const object of copies) {
    console.log(
      `  copy ${object.bucket}/${object.path} (${object.size ?? 'unknown'} bytes)`,
    );
  }
  for (const object of skippedObjects) {
    console.log(`  skip ${object.bucket}/${object.path} (same size)`);
  }
  for (const object of missingObjects) {
    console.log(`  missing ${object.bucket}/${object.path}`);
  }
}

async function copyStorageObjects(sourceClient, targetClient, storageObjects) {
  const missingObjects = storageObjects.filter(
    (object) => object.status === 'missing-source',
  );
  if (missingObjects.length > 0) {
    throw new CopyError(
      'One or more referenced Storage objects are missing from the source.',
    );
  }

  let copied = 0;
  let skipped = 0;
  for (const object of storageObjects) {
    if (object.status === 'skip-same-size') {
      skipped += 1;
      continue;
    }

    const { data, error } = await sourceClient.storage
      .from(object.bucket)
      .download(object.path);
    if (error || !data) {
      throw new CopyError(
        `Could not download ${object.bucket}/${object.path} from source Storage.`,
      );
    }

    const bytes = Buffer.from(await data.arrayBuffer());
    if (object.size !== null && bytes.byteLength !== object.size) {
      throw new CopyError(
        `Downloaded size does not match source metadata for ${object.bucket}/${object.path}.`,
      );
    }

    const uploadOptions = {
      contentType: object.mimeType ?? object.fallbackMimeType ?? undefined,
      upsert: true,
    };
    if (object.cacheControl) {
      uploadOptions.cacheControl = object.cacheControl;
    }

    const { error: uploadError } = await targetClient.storage
      .from(object.bucket)
      .upload(object.path, bytes, uploadOptions);
    if (uploadError) {
      throw new CopyError(
        `Could not upload ${object.bucket}/${object.path} to target Storage.`,
      );
    }
    copied += 1;
  }

  return { copied, skipped };
}

function writeColumns(columns) {
  return columns
    .filter(
      (column) =>
        column.is_generated === 'NEVER' && column.is_identity !== 'YES',
    )
    .map((column) => column.column_name);
}

function sqlValue(columnName, value, columns) {
  const column = columns.find(({ column_name }) => column_name === columnName);
  if (
    value != null &&
    (column?.udt_name === 'json' || column?.udt_name === 'jsonb')
  ) {
    return JSON.stringify(value);
  }
  return value;
}

async function writeInsert(client, plan, row, columns) {
  const columnNames = writeColumns(columns).filter((column) =>
    Object.hasOwn(row.values, column),
  );
  const sql = `insert into public.${quoteIdentifier(plan.name)} (${columnNames
    .map(quoteIdentifier)
    .join(', ')})
    values (${columnNames.map((_, index) => `$${index + 1}`).join(', ')})`;
  const result = await client.query(
    sql,
    columnNames.map((column) => sqlValue(column, row.values[column], columns)),
  );
  if (result.rowCount !== 1) {
    throw new CopyError(`Insert did not affect one row in ${plan.name}.`);
  }
}

async function writeUpdate(client, plan, row, columns) {
  const primaryKey = new Set(plan.spec.primaryKey);
  const columnNames = writeColumns(columns).filter(
    (column) => !primaryKey.has(column) && Object.hasOwn(row.values, column),
  );
  if (columnNames.length === 0) {
    throw new CopyError(`No update columns are available for ${plan.name}.`);
  }

  const where = plan.spec.primaryKey.map(
    (column, index) =>
      `${quoteIdentifier(column)} = $${columnNames.length + index + 1}`,
  );
  const sql = `update public.${quoteIdentifier(plan.name)}
    set ${columnNames.map((column, index) => `${quoteIdentifier(column)} = $${index + 1}`).join(', ')}
    where ${where.join(' and ')}`;
  const primaryValues = plan.spec.primaryKey.map(
    (column) => row.values[column],
  );
  const result = await client.query(sql, [
    ...columnNames.map((column) =>
      sqlValue(column, row.values[column], columns),
    ),
    ...primaryValues,
  ]);
  if (result.rowCount !== 1) {
    throw new CopyError(`Update did not affect one row in ${plan.name}.`);
  }
}

async function writeDelete(client, plan, row) {
  const where = plan.spec.primaryKey.map(
    (column, index) => `${quoteIdentifier(column)} = $${index + 1}`,
  );
  const sql = `delete from public.${quoteIdentifier(plan.name)}
    where ${where.join(' and ')}`;
  const result = await client.query(
    sql,
    plan.spec.primaryKey.map((column) => row[column]),
  );
  if (result.rowCount !== 1) {
    throw new CopyError(`Delete did not affect one row in ${plan.name}.`);
  }
}

async function applyDatabasePlan(client, plans, columnsByTable) {
  for (const plan of plans) {
    for (const row of plan.deletes) {
      try {
        await writeDelete(client, plan, row);
      } catch (error) {
        if (error instanceof CopyError) throw error;
        const code =
          typeof error?.code === 'string' && /^[A-Z0-9]+$/.test(error.code)
            ? ` (${error.code})`
            : '';
        throw new CopyError(
          `Database delete failed for public.${plan.name}${code}.`,
        );
      }
    }

    for (const row of plan.rows) {
      try {
        if (row.operation === 'insert') {
          await writeInsert(client, plan, row, columnsByTable.get(plan.name));
        } else if (row.operation === 'update') {
          await writeUpdate(client, plan, row, columnsByTable.get(plan.name));
        }
      } catch (error) {
        if (error instanceof CopyError) throw error;
        const code =
          typeof error?.code === 'string' && /^[A-Z0-9]+$/.test(error.code)
            ? ` (${error.code})`
            : '';
        throw new CopyError(
          `Database ${row.operation} failed for public.${plan.name}${code}.`,
        );
      }
    }
  }
}

async function main() {
  const options = getOptions(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const environment = readEnvironment();
  const sourcePool = new pg.Pool({
    connectionString: environment.SOURCE_DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 15000,
    application_name: 'catalog-copy-source',
  });
  const targetPool = new pg.Pool({
    connectionString: environment.TARGET_DATABASE_URL,
    max: 2,
    connectionTimeoutMillis: 15000,
    application_name: 'catalog-copy-target',
  });
  const sourceClient = createClient(
    environment.SOURCE_SUPABASE_URL,
    environment.SOURCE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const targetClient = createClient(
    environment.TARGET_SUPABASE_URL,
    environment.TARGET_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  try {
    await requireMarkers(sourcePool, targetPool);
    const columnsByTable = await readAllColumns(sourcePool, targetPool);
    const [sourceRowsByTable, targetRowsByTable] = await Promise.all([
      readRowsByTable(sourcePool),
      readRowsByTable(targetPool),
    ]);
    const targetProfileIds = await readTargetProfileIds(
      targetPool,
      sourceRowsByTable,
    );
    const plan = planCatalogCopy({
      sourceRowsByTable,
      targetRowsByTable,
      targetProfileIds,
    });
    const references = storageReferences(sourceRowsByTable);
    const storageObjects = await buildStoragePlan(
      sourcePool,
      targetPool,
      references,
    );

    printPlan(plan.plans, storageObjects, options.apply ? 'APPLY' : 'DRY RUN');
    if (!options.apply) return;

    const storageResult = await copyStorageObjects(
      sourceClient,
      targetClient,
      storageObjects,
    );

    const client = await targetPool.connect();
    try {
      await client.query('begin isolation level serializable');
      await requireMarkers(sourcePool, client);
      const targetRowsForUpdate = await readRowsByTable(client, true);
      const targetProfilesForUpdate = await readTargetProfileIds(
        client,
        sourceRowsByTable,
      );
      const actualPlan = planCatalogCopy({
        sourceRowsByTable,
        targetRowsByTable: targetRowsForUpdate,
        targetProfileIds: targetProfilesForUpdate,
      });
      await applyDatabasePlan(client, actualPlan.plans, columnsByTable);
      await client.query('commit');
      printPlan(actualPlan.plans, null, 'APPLIED');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }

    console.log(
      `Storage applied: copy=${storageResult.copied} skip_same_size=${storageResult.skipped}`,
    );
  } finally {
    await Promise.allSettled([sourcePool.end(), targetPool.end()]);
  }
}

function safeError(error) {
  if (error instanceof CopyError) return error.message;
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9]+$/.test(error.code)
      ? ` (${error.code})`
      : '';
  return `Catalog copy failed${code}. Credentials and connection strings were not printed.`;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await main();
  } catch (error) {
    console.error(safeError(error));
    process.exitCode = 1;
  }
}
