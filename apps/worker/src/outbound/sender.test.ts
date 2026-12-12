import { describe, expect, it } from 'vitest';
import {
  OUTBOUND_RETRY_DELAYS_MS,
  pacedSendDelayMs,
  providerMessageIdFor,
  resolveRecipientJid,
  retryDelayForAttempt,
  typingDurationMs,
} from './sender.js';

describe('outbound sender helpers', () => {
  it('pins deterministic WhatsApp ids to the SQL fixture', () => {
    expect(providerMessageIdFor('f7300000-0000-4000-8000-000000000201')).toBe(
      '3EB0AC136E1FED8A3D1363F3',
    );
  });

  it('clamps composing duration based on Unicode character count', () => {
    expect(typingDurationMs('')).toBe(1500);
    expect(typingDurationMs('🚗')).toBe(1500);
    expect(typingDurationMs('x'.repeat(50))).toBe(2000);
    expect(typingDurationMs('x'.repeat(300))).toBe(8000);
  });

  it('enforces conversation and global pacing floors', () => {
    expect(pacedSendDelayMs(10_000, null, null, 0)).toBe(0);
    expect(pacedSendDelayMs(10_000, 8_000, 9_500, 1_000)).toBe(2_000);
    expect(pacedSendDelayMs(10_000, 9_000, 9_500, 0)).toBe(2_000);
    expect(pacedSendDelayMs(10_000, null, 9_500, 0)).toBe(500);
  });

  it('uses the configured retry backoff by attempt', () => {
    expect(OUTBOUND_RETRY_DELAYS_MS).toEqual([5000, 30000, 120000, 600000]);
    expect(retryDelayForAttempt(1)).toBe(5000);
    expect(retryDelayForAttempt(4)).toBe(600000);
    expect(retryDelayForAttempt(5)).toBeNull();
  });

  it('prefers the WhatsApp JID and falls back to phone digits', () => {
    expect(resolveRecipientJid('55119999@s.whatsapp.net', '+55119999')).toBe(
      '55119999@s.whatsapp.net',
    );
    expect(resolveRecipientJid(null, '+55 (11) 9999-0000')).toBe(
      '551199990000@s.whatsapp.net',
    );
    expect(resolveRecipientJid(null, null)).toBeNull();
  });
});
