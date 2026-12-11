import type { Database } from '@zenthor/db';

type SourceType = Database['public']['Enums']['source_type'];
type FilterSearchParams =
  URLSearchParams | Record<string, string | string[] | undefined>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sourceTypes: readonly SourceType[] = ['seeds', 'nets', 'spears'];

export type ContactFilters = {
  q?: string;
  etapa?: string | 'fora';
  responsavel?: string | 'nenhum' | 'ia' | 'eu';
  origem?: SourceType;
  detalhe?: string;
  modelo?: string;
  cidade?: string;
  etiqueta?: string;
  optout?: boolean;
  status?: 'lead' | 'cliente';
  pagina?: number;
};

export function escapeLikePattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function buildCityPattern(city: string) {
  return `%${escapeLikePattern(city)}%`;
}

function escapePostgrestQuotedValue(value: string) {
  return value.replace(/[\\"]/g, '\\$&');
}

export function buildSearchClauses(query: string) {
  const searchValue = escapePostgrestQuotedValue(escapeLikePattern(query));
  const clauses = [`name.ilike."%${searchValue}%"`];
  const digits = query.replace(/\D/g, '');

  if (digits) {
    clauses.push(`phone_e164.ilike."%${digits}%"`);
  }

  return clauses;
}

function readParam(params: FilterSearchParams, name: string) {
  if (params instanceof URLSearchParams) {
    return params.get(name) ?? undefined;
  }

  const value = params[name];
  return Array.isArray(value) ? value[0] : value;
}

function readUuid(value: string | undefined) {
  return value && uuidPattern.test(value) ? value : undefined;
}

export function parseContactFilters(
  searchParams: FilterSearchParams,
): ContactFilters {
  const filters: ContactFilters = {};
  const query = readParam(searchParams, 'q')?.trim();
  const stage = readParam(searchParams, 'etapa');
  const assignee = readParam(searchParams, 'responsavel');
  const sourceType = readParam(searchParams, 'origem');
  const sourceDetail = readUuid(readParam(searchParams, 'detalhe'));
  const model = readUuid(readParam(searchParams, 'modelo'));
  const city = readParam(searchParams, 'cidade')?.trim();
  const tag = readUuid(readParam(searchParams, 'etiqueta'));
  const optOut = readParam(searchParams, 'optout');
  const status = readParam(searchParams, 'status');
  const page = readParam(searchParams, 'pagina');

  if (query) {
    filters.q = query;
  }

  if (stage === 'fora' || (stage && uuidPattern.test(stage))) {
    filters.etapa = stage;
  }

  if (
    assignee === 'nenhum' ||
    assignee === 'ia' ||
    assignee === 'eu' ||
    (assignee && uuidPattern.test(assignee))
  ) {
    filters.responsavel = assignee;
  }

  if (sourceType && sourceTypes.includes(sourceType as SourceType)) {
    filters.origem = sourceType as SourceType;
  }

  if (sourceDetail) {
    filters.detalhe = sourceDetail;
  }

  if (model) {
    filters.modelo = model;
  }

  if (city) {
    filters.cidade = city;
  }

  if (tag) {
    filters.etiqueta = tag;
  }

  if (optOut === 'sim') {
    filters.optout = true;
  } else if (optOut === 'nao') {
    filters.optout = false;
  }

  if (status === 'lead' || status === 'cliente') {
    filters.status = status;
  }

  if (page && /^\d+$/.test(page)) {
    const parsedPage = Number(page);

    if (Number.isSafeInteger(parsedPage) && parsedPage >= 1) {
      filters.pagina = parsedPage;
    }
  }

  return filters;
}
