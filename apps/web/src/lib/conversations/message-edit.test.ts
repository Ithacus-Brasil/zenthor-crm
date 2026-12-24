import { describe, expect, it } from 'vitest';
import {
  canDeleteMessage,
  canEditMessage,
  wasRevokeRestoredForUser,
  type EditableConversationMessage,
} from './message-edit';

const message: EditableConversationMessage = {
  created_at: '2026-12-12T20:00:00.000Z',
  direction: 'out',
  sender_kind: 'user',
  sender_user_id: 'user-1',
  status: 'sent',
  type: 'text',
  provider_message_id: 'provider-1',
};
const now = Date.parse(message.created_at) + 10 * 60 * 1000;

describe('canEditMessage', () => {
  it('allows the author to edit a sent text message within 15 minutes', () => {
    expect(canEditMessage(message, 'user-1', now)).toBe(true);
  });

  it('expires edits at the 15-minute boundary', () => {
    expect(
      canEditMessage(
        message,
        'user-1',
        Date.parse(message.created_at) + 15 * 60 * 1000 + 1,
      ),
    ).toBe(false);
  });

  it('rejects a future message timestamp', () => {
    const futureMessage = {
      ...message,
      created_at: new Date(now + 1_000).toISOString(),
    };

    expect(canEditMessage(futureMessage, 'user-1', now)).toBe(false);
  });

  it.each([
    { reason: 'another user', override: { sender_user_id: 'user-2' } },
    { reason: 'inbound messages', override: { direction: 'in' } },
    { reason: 'automation messages', override: { sender_kind: 'automation' } },
    { reason: 'media messages', override: { type: 'image' } },
    { reason: 'queued messages', override: { status: 'queued' } },
    {
      reason: 'messages without a provider id',
      override: { provider_message_id: null },
    },
  ])('rejects $reason', ({ override }) => {
    expect(canEditMessage({ ...message, ...override }, 'user-1', now)).toBe(
      false,
    );
  });

  it('allows managers to edit AI and colleague messages within 15 minutes', () => {
    expect(
      canEditMessage(
        {
          ...message,
          sender_kind: 'ai',
          sender_user_id: null,
        },
        'manager-1',
        now,
        true,
      ),
    ).toBe(true);
  });

  it('allows text and media caption editing but not deleted messages', () => {
    expect(
      canEditMessage(
        { ...message, type: 'image', caption: 'Legenda' },
        'user-1',
        now,
      ),
    ).toBe(true);
    expect(
      canEditMessage({ ...message, deleted_at: now.toString() }, 'user-1', now),
    ).toBe(false);
  });

  it('enforces the 60-hour delete window and manager permission', () => {
    expect(canDeleteMessage(message, 'user-1', now)).toBe(true);
    expect(
      canDeleteMessage(
        {
          ...message,
          sender_kind: 'ai',
          sender_user_id: null,
        },
        'manager-1',
        now,
        true,
      ),
    ).toBe(true);
    expect(
      canDeleteMessage(message, 'user-1', now + 60 * 60 * 60 * 1000 + 1),
    ).toBe(false);
    expect(
      canDeleteMessage({ ...message, sender_user_id: 'user-2' }, 'user-1', now),
    ).toBe(false);
  });
});

describe('wasRevokeRestoredForUser', () => {
  it('matches a restored message previously deleted by the current user', () => {
    expect(
      wasRevokeRestoredForUser(
        {
          deleted_at: '2026-12-12T20:10:00.000Z',
          deleted_by_user_id: 'user-1',
        },
        { deleted_at: null, deleted_by_user_id: null },
        'user-1',
      ),
    ).toBe(true);
  });

  it.each([
    {
      reason: 'was not deleted before',
      previous: { deleted_at: null, deleted_by_user_id: 'user-1' },
      next: { deleted_at: null, deleted_by_user_id: null },
      userId: 'user-1',
    },
    {
      reason: 'was deleted by another user',
      previous: {
        deleted_at: '2026-12-12T20:10:00.000Z',
        deleted_by_user_id: 'user-2',
      },
      next: { deleted_at: null, deleted_by_user_id: null },
      userId: 'user-1',
    },
    {
      reason: 'remains deleted',
      previous: {
        deleted_at: '2026-12-12T20:10:00.000Z',
        deleted_by_user_id: 'user-1',
      },
      next: {
        deleted_at: '2026-12-12T20:10:00.000Z',
        deleted_by_user_id: 'user-1',
      },
      userId: 'user-1',
    },
  ])(
    'does not match when the message $reason',
    ({ previous, next, userId }) => {
      expect(wasRevokeRestoredForUser(previous, next, userId)).toBe(false);
    },
  );
});
