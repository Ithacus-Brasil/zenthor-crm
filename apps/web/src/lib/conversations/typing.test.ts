import { describe, expect, it } from 'vitest';
import { contactTypingWindowMs, isContactTyping } from './typing';

describe('isContactTyping', () => {
  const now = Date.parse('2026-12-12T20:00:00.000Z');

  it('is active for less than fifteen seconds', () => {
    expect(
      isContactTyping(
        new Date(now - contactTypingWindowMs + 1).toISOString(),
        now,
      ),
    ).toBe(true);
    expect(
      isContactTyping(new Date(now - contactTypingWindowMs).toISOString(), now),
    ).toBe(false);
  });

  it('ignores missing, invalid, and future timestamps', () => {
    expect(isContactTyping(null, now)).toBe(false);
    expect(isContactTyping('invalid', now)).toBe(false);
    expect(isContactTyping(new Date(now + 1).toISOString(), now)).toBe(false);
  });
});
