import { describe, expect, it } from 'vitest';
import {
  parsePipelineFilters,
  parsePipelinePhase,
  pipelinePhaseValue,
} from './filters';

const uuid = '550e8400-e29b-41d4-a716-446655440000';

describe('pipeline filters', () => {
  it('defaults to sales and accepts the pre-sales phase', () => {
    expect(parsePipelinePhase(undefined)).toBe('vendas');
    expect(parsePipelinePhase('pre-vendas')).toBe('pre-vendas');
    expect(parsePipelinePhase(['pre-vendas', 'vendas'])).toBe('pre-vendas');
    expect(pipelinePhaseValue('vendas')).toBe('sales');
    expect(pipelinePhaseValue('pre-vendas')).toBe('presales');
  });

  it('reuses only the supported contact filters', () => {
    expect(
      parsePipelineFilters({
        q: ' Maria ',
        responsavel: 'ia',
        origem: 'seeds',
        modelo: uuid,
        etiqueta: uuid,
        etapa: uuid,
        detalhe: uuid,
        cidade: 'Goiânia',
        status: 'cliente',
      }),
    ).toEqual({
      q: 'Maria',
      responsavel: 'ia',
      origem: 'seeds',
      modelo: uuid,
      etiqueta: uuid,
    });
  });
});
