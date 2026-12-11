import { describe, expect, it } from 'vitest';
import {
  TIMEZONE,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  parseBRL,
  zonedDayKey,
} from '../src/index.js';

describe('international formatting', () => {
  it('exports the business timezone', () => {
    expect(TIMEZONE).toBe('America/Sao_Paulo');
  });

  it('formats BRL currency and tolerates locale spacing differences', () => {
    const normalized = formatCurrencyBRL(13990).replace(/\u00a0/g, ' ');

    expect(normalized).toMatch(/^R\$\s13\.990,00$/);
  });

  it.each([
    { input: '12.990,00', expected: 12990 },
    { input: '12990', expected: 12990 },
    { input: '12990,5', expected: 12990.5 },
    { input: 'R$ 1.234,56', expected: 1234.56 },
  ])('parses $input as BRL', ({ input, expected }) => {
    expect(parseBRL(input)).toBe(expected);
  });

  it.each(['', 'abc', '1.234,567', '-12990', 'R$ -1,00'])(
    'rejects invalid BRL input %s',
    (input) => {
      expect(parseBRL(input)).toBeNull();
    },
  );

  it('formats dates using the São Paulo calendar day', () => {
    const instant = '2024-03-01T01:30:00.000Z';

    expect(formatDateBR(instant)).toBe('29/02/2024');
    expect(formatDateTimeBR(instant)).toBe('29/02/2024 22:30');
    expect(zonedDayKey(instant)).toBe('2024-02-29');
  });

  it('accepts Date values', () => {
    expect(formatDateBR(new Date('2025-07-09T12:00:00.000Z'))).toBe(
      '09/07/2025',
    );
  });
});
