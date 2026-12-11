import { describe, expect, it } from 'vitest';
import {
  TIMEZONE,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatPhoneBR,
  normalizePhoneBR,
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

  it.each([
    { input: '(62) 99999-0000', expected: '+5562999990000' },
    { input: '62 3232-0000', expected: '+556232320000' },
    { input: '5562999990000', expected: '+5562999990000' },
    { input: '552199999000', expected: '+552199999000' },
    { input: '+55 (62) 99999-0000', expected: '+5562999990000' },
    { input: '+12345678', expected: '+12345678' },
    { input: '+123456789012345', expected: '+123456789012345' },
  ])('normalizes $input to a Brazilian E.164 number', ({ input, expected }) => {
    expect(normalizePhoneBR(input)).toBe(expected);
  });

  it.each([
    '',
    '123456789',
    '+00000000000',
    'abc',
    '62 3232-0000 ramal 123',
    '123456789012',
    '1234567890123',
    '+1234567',
    '+1234567890123456',
  ])('rejects invalid phone input %s', (input) => {
    expect(normalizePhoneBR(input)).toBeNull();
  });

  it.each([
    { input: '+5562999990000', expected: '(62) 99999-0000' },
    { input: '+556232320000', expected: '(62) 3232-0000' },
    { input: '+14155552671', expected: '+14155552671' },
  ])('formats $input as a Brazilian phone', ({ input, expected }) => {
    expect(formatPhoneBR(input)).toBe(expected);
  });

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
