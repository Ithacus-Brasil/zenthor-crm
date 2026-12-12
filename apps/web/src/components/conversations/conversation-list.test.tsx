// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationList } from './conversation-list';
import type { ConversationListRow } from '@/lib/conversations/query';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const conversation = {
  id: 'conversation-1',
  channel_id: 'channel-1',
  contact_id: 'contact-1',
  inbox: 'sales',
  unread_count: 0,
  last_message_at: '2026-12-12T20:00:00.000Z',
  last_message_preview: '🎤 Áudio',
  last_message_direction: 'in',
  ai_paused: false,
  contact_typing_at: null,
  contact: {
    id: 'contact-1',
    name: 'Mariana Costa',
    phone_e164: null,
    city: null,
    created_at: '2026-12-12T20:00:00.000Z',
    stage_id: null,
    assignee_kind: 'none',
    assignee_user_id: null,
    source_type: null,
    model_interest_id: null,
    opt_out: false,
    stage: null,
    assignee: null,
    model: null,
  },
} as unknown as ConversationListRow;

describe('ConversationList', () => {
  it('shows an audio duration and omits an empty stage', () => {
    const { container } = render(
      <ConversationList
        lastMessageAudioDurationS={3}
        now={Date.now()}
        rows={[conversation]}
        selectedId={conversation.id}
      />,
    );

    expect(screen.getByText('Áudio · 0:03')).not.toBeNull();
    expect(screen.queryByText('—')).toBeNull();
    expect(container.querySelector('[data-slot="tag"]')).toBeNull();
    const icon = container.querySelector('svg[aria-hidden="true"]');
    expect(icon?.getAttribute('width')).toBe('14');
    expect(icon?.getAttribute('class')).toContain('text-texto2');
  });
});
