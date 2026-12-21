import { normalizePhoneBR } from '@zenthor/core';

export const contactImportFields = [
  'phone',
  'name',
  'stage',
  'seller',
  'source',
  'city',
  'model',
  'notes',
  'tags',
] as const;

export type ContactImportField = (typeof contactImportFields)[number];
export type CsvHeaderMapping = Record<ContactImportField, string>;

export type ParsedCsv = {
  delimiter: ',' | ';';
  headers: string[];
  rows: string[][];
  rowNumbers: number[];
};

export type ContactImportRow = {
  row: number;
  phone: string;
  name?: string;
  stage?: string;
  seller?: string;
  source?: string;
  city?: string;
  model?: string;
  notes?: string;
  tags: string[];
};

export type ContactImportError = {
  row: number;
  field: string;
  message: string;
};

export type ContactImportPreviewRow = {
  fields: Partial<Record<ContactImportField, string>>;
  phoneIsValid: boolean;
  row: number;
};

export type ContactImportPreview = {
  invalidPhoneRows: number[];
  previewRows: ContactImportPreviewRow[];
  rows: ContactImportRow[];
  totalRows: number;
};

function detectDelimiter(input: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];

    if (character === '"') {
      if (inQuotes && input[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && (character === '\r' || character === '\n')) {
      break;
    } else if (!inQuotes && character === ',') {
      commas += 1;
    } else if (!inQuotes && character === ';') {
      semicolons += 1;
    }
  }

  return semicolons > commas ? ';' : ',';
}

export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let afterQuote = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterQuote = true;
        }
      } else {
        cell += character;
      }
      continue;
    }

    if (afterQuote) {
      if (character === delimiter) {
        row.push(cell);
        cell = '';
        afterQuote = false;
      } else if (character === '\r' || character === '\n') {
        row.push(cell);
        records.push(row);
        row = [];
        cell = '';
        afterQuote = false;
        if (character === '\r' && text[index + 1] === '\n') index += 1;
      } else {
        throw new SyntaxError('Unexpected character after a quoted field');
      }
      continue;
    }

    if (character === '"') {
      if (cell.length > 0) {
        throw new SyntaxError('Unexpected quote in an unquoted field');
      }
      inQuotes = true;
    } else if (character === delimiter) {
      row.push(cell);
      cell = '';
    } else if (character === '\r' || character === '\n') {
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
      if (character === '\r' && text[index + 1] === '\n') index += 1;
    } else {
      cell += character;
    }
  }

  if (inQuotes) {
    throw new SyntaxError('Unclosed quoted field');
  }

  if (row.length > 0 || cell.length > 0 || afterQuote) {
    row.push(cell);
    records.push(row);
  }

  const nonEmptyRecords = records
    .map((record, index) => ({ record, rowNumber: index + 1 }))
    .filter(({ record }) => record.some((value) => value.trim() !== ''));
  const [header, ...rows] = nonEmptyRecords;

  return {
    delimiter,
    headers: (header?.record ?? []).map((value) => value.trim()),
    rows: rows.map(({ record }) => record),
    rowNumbers: rows.map(({ rowNumber }) => rowNumber),
  };
}

function normalizeHeader(header: string) {
  return header
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]/g, '');
}

const headerSynonyms: Record<ContactImportField, string[]> = {
  phone: ['telefone', 'celular', 'whatsapp', 'fone'],
  name: ['nome'],
  stage: ['etapa'],
  seller: ['vendedor', 'responsavel'],
  source: ['origem'],
  city: ['cidade'],
  model: ['modelo', 'interesse'],
  notes: ['observacoes', 'observacao', 'notas', 'nota'],
  tags: ['etiquetas', 'etiqueta', 'tags'],
};

export function suggestContactHeaderMapping(
  headers: string[],
): CsvHeaderMapping {
  const normalizedHeaders = headers.map(normalizeHeader);
  const mapping = Object.fromEntries(
    contactImportFields.map((field) => [field, '']),
  ) as CsvHeaderMapping;
  const usedIndices = new Set<number>();

  const matchers = [
    (header: string, synonym: string) => header === synonym,
    (header: string, synonym: string) => header.includes(synonym),
  ];

  for (const matches of matchers) {
    for (const field of contactImportFields) {
      if (mapping[field] !== '') continue;

      const matchIndex = normalizedHeaders.findIndex(
        (header, index) =>
          !usedIndices.has(index) &&
          headerSynonyms[field].some((synonym) => matches(header, synonym)),
      );

      if (matchIndex >= 0) {
        mapping[field] = String(matchIndex);
        usedIndices.add(matchIndex);
      }
    }
  }

  return mapping;
}

export function buildContactImportPreview(
  rows: string[][],
  mapping: CsvHeaderMapping,
  rowNumbers?: number[],
): ContactImportPreview {
  const validRows: ContactImportRow[] = [];
  const invalidPhoneRows: number[] = [];
  const previewRows: ContactImportPreviewRow[] = [];

  rows.forEach((cells, index) => {
    const row = rowNumbers?.[index] ?? index + 2;
    const fields: Partial<Record<ContactImportField, string>> = {};

    for (const field of contactImportFields) {
      const selectedIndex = mapping[field];
      if (selectedIndex === '') continue;

      const value = cells[Number(selectedIndex)]?.trim() ?? '';
      if (value) fields[field] = value;
    }

    const normalizedPhone = normalizePhoneBR(fields.phone ?? '');
    const phoneIsValid = normalizedPhone !== null;
    previewRows.push({ fields, phoneIsValid, row });

    if (!phoneIsValid) {
      invalidPhoneRows.push(row);
      return;
    }

    const tags = (fields.tags ?? '')
      .split(/[,;|]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    const mappedRow: ContactImportRow = {
      row,
      phone: normalizedPhone,
      tags,
    };

    for (const field of contactImportFields) {
      if (field === 'phone' || field === 'tags') continue;
      const value = fields[field];
      if (value) mappedRow[field] = value;
    }

    validRows.push(mappedRow);
  });

  return {
    invalidPhoneRows,
    previewRows: previewRows.slice(0, 20),
    rows: validRows,
    totalRows: rows.length,
  };
}

type CsvValue = string | number | boolean | null | undefined;

function serializeCell(value: CsvValue) {
  let text = value === null || value === undefined ? '' : String(value);

  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  if (/[;"\r\n]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvValue[])[],
) {
  const records = [headers, ...rows];

  return `\uFEFF${records
    .map((row) => row.map(serializeCell).join(';'))
    .join('\r\n')}\r\n`;
}
