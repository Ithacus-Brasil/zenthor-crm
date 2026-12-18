import { describe, expect, it } from 'vitest';
import {
  formatConversationTime,
  formatMessageDay,
  formatMessageTime,
} from './time';

describe('São Paulo conversation time formatting', () => {
  it('formats clock times in America/Sao_Paulo', () => {
    expect(formatMessageTime('2026-12-13T02:30:00.000Z')).toBe('23:30');
  });

  it('keeps the local day boundary across UTC midnight', () => {
    const now = new Date('2026-12-13T03:30:00.000Z');

    expect(formatConversationTime('2026-12-13T02:30:00.000Z', now)).toBe(
      'Ontem',
    );
    expect(formatMessageDay('2026-12-13T02:30:00.000Z', now)).toBe('Ontem');
    expect(formatMessageDay('2026-12-13T03:30:00.000Z', now)).toBe('Hoje');
  });

  it('falls back to calendar dates and ignores invalid values', () => {
    expect(
      formatConversationTime(
        '2026-12-06T14:00:00.000Z',
        new Date('2026-12-13T14:00:00.000Z'),
      ),
    ).toBe('06/12');
    expect(
      formatConversationTime(
        '2026-12-11T14:00:00.000Z',
        new Date('2026-12-13T14:00:00.000Z'),
      ),
    ).toBe('sex.');
    expect(formatMessageDay('not-a-date')).toBe('');
    expect(formatMessageTime(null)).toBe('');
  });
});
