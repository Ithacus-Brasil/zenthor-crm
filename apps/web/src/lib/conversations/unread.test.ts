import { describe, expect, it } from 'vitest';
import { shouldMarkConversationRead } from './unread';

describe('shouldMarkConversationRead', () => {
  it('requires the thread to be near the bottom and visible', () => {
    expect(shouldMarkConversationRead(80, 'visible')).toBe(true);
    expect(shouldMarkConversationRead(81, 'visible')).toBe(false);
    expect(shouldMarkConversationRead(0, 'hidden')).toBe(false);
  });
});
