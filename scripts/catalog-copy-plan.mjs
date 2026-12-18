export const COPY_TABLE_SPECS = [
  { name: 'products', primaryKey: ['id'] },
  {
    name: 'product_variants',
    primaryKey: ['id'],
    foreignKeys: { product_id: 'products' },
    stockColumns: ['quantity'],
  },
  {
    name: 'product_media',
    primaryKey: ['id'],
    foreignKeys: { product_id: 'products', variant_id: 'product_variants' },
  },
  {
    name: 'saved_files',
    primaryKey: ['id'],
    foreignKeys: { product_id: 'products' },
    userReferenceColumns: ['created_by'],
    switchColumns: ['ai_can_send'],
  },
  {
    name: 'store_settings',
    primaryKey: ['id'],
    naturalKey: ['id'],
    userReferenceColumns: ['updated_by'],
  },
  { name: 'opening_hours', primaryKey: ['weekday'], naturalKey: ['weekday'] },
  { name: 'holidays', primaryKey: ['id'] },
  {
    name: 'app_settings',
    primaryKey: ['id'],
    naturalKey: ['id'],
    userReferenceColumns: ['updated_by'],
    switchColumns: ['automations_enabled'],
  },
  {
    name: 'pipeline_stages',
    primaryKey: ['id'],
    naturalKey: (row) => (row.system_kind == null ? null : ['system_kind']),
  },
  {
    name: 'lost_reasons',
    primaryKey: ['id'],
    naturalKey: (row) => (row.system_kind == null ? null : ['system_kind']),
  },
  { name: 'tags', primaryKey: ['id'] },
  {
    name: 'source_details',
    primaryKey: ['id'],
    naturalKey: ['source_type', 'label'],
  },
  {
    name: 'quick_replies',
    primaryKey: ['id'],
    arrayForeignKeys: { media_ids: 'product_media' },
  },
  {
    name: 'automation_messages',
    primaryKey: ['code'],
    naturalKey: ['code'],
    userReferenceColumns: ['updated_by'],
    switchColumns: ['enabled'],
  },
  {
    name: 'ai_settings',
    primaryKey: ['id'],
    naturalKey: ['id'],
    userReferenceColumns: ['updated_by'],
    preserveTargetColumns: ['updated_by'],
    switchColumns: [
      'enabled',
      'handoff_on_qualified',
      'handoff_on_human_request',
      'handoff_on_visit_scheduled',
      'handoff_on_discount_request',
      'handoff_on_price_question',
    ],
  },
  {
    name: 'ai_rules',
    primaryKey: ['id'],
    naturalKey: (row) =>
      row.system_key == null ? null : ['system_key'],
    mirror: (row) => row.system_key == null,
    switchColumns: (row) =>
      row.system_key == null ? [] : ['enabled'],
  },
  {
    name: 'ai_faqs',
    primaryKey: ['id'],
    mirror: () => true,
  },
];

export const COPY_TABLES = COPY_TABLE_SPECS.map(({ name }) => name);

const IGNORED_COMPARISON_COLUMNS = new Set(['updated_at']);

function canonicalize(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize(value[key])]),
    );
  }

  return value;
}

function valuesEqual(left, right) {
  return (
    JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right))
  );
}

function keyFor(row, columns) {
  const values = columns.map((column) => row[column]);
  if (values.some((value) => value === undefined || value === null)) {
    return null;
  }
  return JSON.stringify(canonicalize(values));
}

function primaryValue(row, columns) {
  const values = columns.map((column) => row[column]);
  if (values.some((value) => value === undefined || value === null)) {
    throw new Error('A copied row is missing its primary key.');
  }
  return columns.length === 1 ? values[0] : values;
}

function primaryKeyFor(row, columns) {
  return JSON.stringify(canonicalize(primaryValue(row, columns)));
}

function indexRows(rows, keySelector, label) {
  const index = new Map();
  for (const row of rows) {
    const key = keySelector(row);
    if (key === null) continue;
    if (index.has(key)) {
      throw new Error(`Duplicate ${label} in the copy plan.`);
    }
    index.set(key, row);
  }
  return index;
}

function naturalKeyColumns(spec, row) {
  if (!spec.naturalKey) return null;
  return typeof spec.naturalKey === 'function'
    ? spec.naturalKey(row)
    : spec.naturalKey;
}

function switchColumnsFor(spec, row) {
  if (!spec.switchColumns) return [];
  return typeof spec.switchColumns === 'function'
    ? spec.switchColumns(row)
    : spec.switchColumns;
}

function transformRow({
  spec,
  sourceRow,
  targetRow,
  idMaps,
  targetProfileIds,
}) {
  const values = { ...sourceRow };

  for (const [column, referencedTable] of Object.entries(
    spec.foreignKeys ?? {},
  )) {
    const sourceId = sourceRow[column];
    if (sourceId == null) continue;
    const mappedId = idMaps.get(referencedTable)?.get(String(sourceId));
    if (mappedId === undefined) {
      throw new Error(
        `A ${spec.name} row references a row outside the catalog copy.`,
      );
    }
    values[column] = mappedId;
  }

  for (const [column, referencedTable] of Object.entries(
    spec.arrayForeignKeys ?? {},
  )) {
    const sourceIds = sourceRow[column] ?? [];
    const referencedIds = idMaps.get(referencedTable);
    values[column] = sourceIds.map((sourceId) => {
      const mappedId = referencedIds?.get(String(sourceId));
      if (mappedId === undefined) {
        throw new Error(
          `A ${spec.name} row references a row outside the catalog copy.`,
        );
      }
      return mappedId;
    });
  }

  for (const column of spec.userReferenceColumns ?? []) {
    const userId = values[column];
    if (userId != null && !targetProfileIds.has(String(userId))) {
      values[column] = null;
    }
  }

  const switchColumns = switchColumnsFor(spec, sourceRow);
  if (targetRow) {
    for (const column of [
      ...switchColumns,
      ...(spec.stockColumns ?? []),
      ...(spec.preserveTargetColumns ?? []),
    ]) {
      values[column] = targetRow[column];
    }
    for (const column of spec.primaryKey) {
      values[column] = targetRow[column];
    }
  } else {
    for (const column of switchColumns) {
      values[column] = false;
    }
    for (const column of spec.stockColumns ?? []) {
      values[column] = 0;
    }
  }

  return values;
}

function rowDiffers(values, targetRow, primaryKey) {
  return Object.keys(values).some((column) => {
    if (primaryKey.includes(column) || IGNORED_COMPARISON_COLUMNS.has(column)) {
      return false;
    }
    return !valuesEqual(values[column], targetRow[column]);
  });
}

export function planTableRows({
  spec,
  sourceRows,
  targetRows,
  idMaps = new Map(),
  targetProfileIds = new Set(),
}) {
  const sourceRowsToCopy = [];
  let demoExcluded = 0;
  for (const row of sourceRows) {
    if (row.is_demo === true) {
      demoExcluded += 1;
    } else {
      sourceRowsToCopy.push(row);
    }
  }

  const targetRowsToMatch = targetRows.filter((row) => row.is_demo !== true);
  const targetByPrimaryKey = indexRows(
    targetRowsToMatch,
    (row) => primaryKeyFor(row, spec.primaryKey),
    `${spec.name} primary key`,
  );
  const targetByNaturalKey = indexRows(
    targetRowsToMatch,
    (row) => {
      const columns = naturalKeyColumns(spec, row);
      return columns ? keyFor(row, columns) : null;
    },
    `${spec.name} natural key`,
  );

  const seenTargetKeys = new Set();
  const seenSourceNaturalKeys = new Set();
  const idMap = new Map();
  const plannedRows = [];
  let insert = 0;
  let update = 0;
  let unchanged = 0;

  for (const sourceRow of sourceRowsToCopy) {
    const sourcePrimaryKey = primaryKeyFor(sourceRow, spec.primaryKey);
    const columns = naturalKeyColumns(spec, sourceRow);
    const naturalKey = columns ? keyFor(sourceRow, columns) : null;
    if (naturalKey && seenSourceNaturalKeys.has(naturalKey)) {
      throw new Error(`Duplicate source natural key in ${spec.name}.`);
    }
    if (naturalKey) seenSourceNaturalKeys.add(naturalKey);

    const naturalMatch = naturalKey ? targetByNaturalKey.get(naturalKey) : null;
    const primaryMatch = targetByPrimaryKey.get(sourcePrimaryKey);
    if (naturalMatch && primaryMatch && naturalMatch !== primaryMatch) {
      throw new Error(`Conflicting matches in ${spec.name}.`);
    }
    const targetRow = naturalMatch ?? primaryMatch;

    const targetKey = targetRow
      ? primaryKeyFor(targetRow, spec.primaryKey)
      : null;
    if (targetKey && seenTargetKeys.has(targetKey)) {
      throw new Error(`Multiple source rows match one ${spec.name} row.`);
    }
    if (targetKey) seenTargetKeys.add(targetKey);

    const mappedPrimaryKey = targetRow
      ? primaryValue(targetRow, spec.primaryKey)
      : primaryValue(sourceRow, spec.primaryKey);
    idMap.set(
      String(primaryValue(sourceRow, spec.primaryKey)),
      mappedPrimaryKey,
    );
    plannedRows.push({
      sourceRow,
      targetRow,
      mappedPrimaryKey,
    });
  }

  for (const planned of plannedRows) {
    const values = transformRow({
      spec,
      sourceRow: planned.sourceRow,
      targetRow: planned.targetRow,
      idMaps,
      targetProfileIds,
    });

    if (planned.targetRow) {
      for (const column of spec.primaryKey) {
        values[column] = planned.targetRow[column];
      }
      if (rowDiffers(values, planned.targetRow, spec.primaryKey)) {
        update += 1;
        planned.operation = 'update';
      } else {
        unchanged += 1;
        planned.operation = 'skip';
      }
    } else {
      insert += 1;
      planned.operation = 'insert';
    }

    planned.values = values;
  }

  const deletes = spec.mirror
    ? targetRows.filter(
        (row) =>
          spec.mirror(row) &&
          !seenTargetKeys.has(primaryKeyFor(row, spec.primaryKey)),
      )
    : [];

  return {
    name: spec.name,
    spec,
    rows: plannedRows,
    deletes,
    idMap,
    counts: {
      insert,
      update,
      skip: unchanged + demoExcluded,
      delete: deletes.length,
      demoExcluded,
    },
  };
}

export function planCatalogCopy({
  sourceRowsByTable,
  targetRowsByTable,
  targetProfileIds = new Set(),
}) {
  const idMaps = new Map();
  const plans = [];

  for (const spec of COPY_TABLE_SPECS) {
    const plan = planTableRows({
      spec,
      sourceRows: sourceRowsByTable[spec.name] ?? [],
      targetRows: targetRowsByTable[spec.name] ?? [],
      idMaps,
      targetProfileIds,
    });
    idMaps.set(spec.name, plan.idMap);
    plans.push(plan);
  }

  return { plans, idMaps };
}
