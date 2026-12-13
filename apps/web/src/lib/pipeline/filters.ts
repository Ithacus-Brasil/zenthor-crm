import { parseContactFilters } from '@/lib/contacts/filters';

export type PipelinePhase = 'vendas' | 'pre-vendas';
export type PipelineSearchParams = Record<
  string,
  string | string[] | undefined
>;

const contactFilterKeys = [
  'q',
  'responsavel',
  'origem',
  'modelo',
  'etiqueta',
] as const;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parsePipelinePhase(value: string | string[] | undefined) {
  return firstParam(value) === 'pre-vendas' ? 'pre-vendas' : 'vendas';
}

export function parsePipelineFilters(params: PipelineSearchParams) {
  const contactParams: Record<string, string | undefined> = {};

  for (const key of contactFilterKeys) {
    contactParams[key] = firstParam(params[key]);
  }

  return parseContactFilters(contactParams);
}

export function pipelinePhaseValue(phase: PipelinePhase) {
  return phase === 'pre-vendas' ? 'presales' : 'sales';
}
