import { describe, expect, it } from 'vitest';
import {
  buildCityPattern,
  buildSearchClauses,
  escapeLikePattern,
  parseContactFilters,
} from './filters';

const uuid = '550e8400-e29b-41d4-a716-446655440000';

describe('parseContactFilters', () => {
  it('parses supported URL search parameters', () => {
    const params = new URLSearchParams({
      q: '  Maria  ',
      etapa: uuid,
      responsavel: 'eu',
      origem: 'nets',
      detalhe: uuid,
      modelo: uuid,
      cidade: ' Goiânia ',
      etiqueta: uuid,
      optout: 'nao',
      status: 'cliente',
      pagina: '3',
    });

    expect(parseContactFilters(params)).toEqual({
      q: 'Maria',
      etapa: uuid,
      responsavel: 'eu',
      origem: 'nets',
      detalhe: uuid,
      modelo: uuid,
      cidade: 'Goiânia',
      etiqueta: uuid,
      optout: false,
      status: 'cliente',
      pagina: 3,
    });
  });

  it('accepts the special filter values and uuid selections', () => {
    expect(
      parseContactFilters({
        etapa: 'fora',
        responsavel: 'nenhum',
        origem: 'seeds',
        optout: 'sim',
        status: 'lead',
        pagina: '1',
      }),
    ).toEqual({
      etapa: 'fora',
      responsavel: 'nenhum',
      origem: 'seeds',
      optout: true,
      status: 'lead',
      pagina: 1,
    });
    expect(
      parseContactFilters({
        responsavel: '550e8400-e29b-41d4-a716-446655440000',
      }).responsavel,
    ).toBe(uuid);
    expect(parseContactFilters({ responsavel: 'ia' }).responsavel).toBe('ia');
  });

  it('ignores invalid values', () => {
    expect(
      parseContactFilters({
        etapa: 'not-a-uuid',
        responsavel: 'admin',
        origem: 'whatsapp',
        detalhe: 'invalid',
        modelo: 'invalid',
        etiqueta: 'invalid',
        optout: 'yes',
        status: 'customer',
        pagina: '1.5',
      }),
    ).toEqual({});
  });

  it('uses the first value from array-backed search parameters', () => {
    expect(
      parseContactFilters({ q: ['Ana', 'Bruno'], pagina: ['2', '3'] }),
    ).toEqual({ q: 'Ana', pagina: 2 });
  });
});

describe('buildSearchClauses', () => {
  it('keeps commas and parentheses inside the quoted name pattern', () => {
    expect(buildSearchClauses('Silva, João')).toEqual([
      'name.ilike."%Silva, João%"',
    ]);
    expect(buildSearchClauses('Silva (João)')).toEqual([
      'name.ilike."%Silva (João)%"',
    ]);
  });

  it('escapes LIKE wildcards and PostgREST quoted values in two layers', () => {
    expect(escapeLikePattern('100%_')).toBe(String.raw`100\%\_`);
    expect(escapeLikePattern('a\\b')).toBe(String.raw`a\\b`);
    expect(buildSearchClauses('100%')).toEqual([
      String.raw`name.ilike."%100\\%%"`,
      'phone_e164.ilike."%100%"',
    ]);
    expect(buildSearchClauses('João "Silva"')).toEqual([
      String.raw`name.ilike."%João \"Silva\"%"`,
    ]);
    expect(buildSearchClauses('a\\b')).toEqual([
      String.raw`name.ilike."%a\\\\b%"`,
    ]);
  });

  it('uses LIKE escaping for the city filter pattern', () => {
    expect(buildCityPattern('100%_')).toBe(String.raw`%100\%\_%`);
  });
});
