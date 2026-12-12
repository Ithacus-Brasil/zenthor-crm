import { describe, expect, it } from 'vitest';
import { formatContactInteractionDate } from './dates';

describe('formatContactInteractionDate', () => {
  const now = new Date('2025-03-08T12:00:00-03:00');

  it('uses relative labels for recent interactions', () => {
    expect(formatContactInteractionDate('2025-03-08T15:00:00.000Z', now)).toBe(
      'hoje',
    );
    expect(formatContactInteractionDate('2025-03-07T15:00:00.000Z', now)).toBe(
      'ontem',
    );
    expect(formatContactInteractionDate('2025-03-05T15:00:00.000Z', now)).toBe(
      'há 3 dias',
    );
  });

  it('uses day and month for older interactions', () => {
    expect(formatContactInteractionDate('2025-03-01T15:00:00.000Z', now)).toBe(
      '01/03',
    );
  });

  it('returns a dash for missing or invalid dates', () => {
    expect(formatContactInteractionDate(null, now)).toBe('—');
    expect(formatContactInteractionDate('invalid', now)).toBe('—');
  });
});
