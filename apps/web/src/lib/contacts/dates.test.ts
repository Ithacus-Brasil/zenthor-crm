import { describe, expect, it } from 'vitest';
import { formatContactInteractionDate, recoveryDateStatus } from './dates';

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

describe('recoveryDateStatus', () => {
  it('uses Sao Paulo calendar days around UTC midnight', () => {
    const now = new Date('2025-03-08T01:00:00.000Z');

    expect(recoveryDateStatus('2025-03-07', now)).toEqual({ kind: 'today' });
    expect(recoveryDateStatus('2025-03-06', now)).toEqual({
      kind: 'overdue',
      days: 1,
    });
    expect(recoveryDateStatus('2025-03-08', now)).toEqual({
      kind: 'future',
      days: 1,
    });
  });

  it('returns an empty state for missing or invalid dates', () => {
    expect(recoveryDateStatus(null)).toEqual({ kind: 'none' });
    expect(recoveryDateStatus('2025-02-30')).toEqual({ kind: 'none' });
  });
});
