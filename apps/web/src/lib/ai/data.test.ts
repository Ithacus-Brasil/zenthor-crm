import { describe, expect, it } from 'vitest';
import { formatAiLastUpdated } from './data';

describe('formatAiLastUpdated', () => {
  it('uses São Paulo time and relative dates', () => {
    const now = new Date('2026-12-15T15:00:00.000Z');

    expect(formatAiLastUpdated('2026-12-15T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, hoje às 08:20',
    );
    expect(formatAiLastUpdated('2026-12-14T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, ontem às 08:20',
    );
    expect(formatAiLastUpdated('2026-12-10T11:20:00.000Z', 'Ana', now)).toBe(
      'Última alteração: Ana, 10/12 às 08:20',
    );
  });
});
