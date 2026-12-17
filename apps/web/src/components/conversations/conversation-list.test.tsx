// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationList } from './conversation-list';
import type { ConversationListRow } from '@/lib/conversations/query';

const navigation = vi.hoisted(() => ({
  pathname: '/conversas',
  search: '',
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({
    push: navigation.push,
    replace: navigation.replace,
  }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

afterEach(() => {
  cleanup();
  navigation.pathname = '/conversas';
  navigation.search = '';
  vi.clearAllMocks();
});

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
        canManageWhatsApp={false}
        filters={{ f: 'all', inbox: 'sales' }}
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

  it('clears filters on the current conversation path without remounting its thread', async () => {
    const user = userEvent.setup();
    const threadMount = vi.fn();
    function OpenThread() {
      useEffect(() => {
        threadMount();
      }, []);
      return <div data-testid="open-thread">Open thread</div>;
    }

    navigation.pathname = '/conversas/conversation-1';
    navigation.search = '?q=sem+resultado&etapa=stage-1&f=unread&envio=run-1';
    render(
      <>
        <ConversationList
          canManageWhatsApp
          filters={{
            f: 'unread',
            inbox: 'sales',
            q: 'sem resultado',
            etapa: 'stage-1',
          }}
          now={Date.now()}
          rows={[]}
          selectedId="conversation-1"
        />
        <OpenThread />
      </>,
    );

    const clearButton = screen.getByRole('button', { name: 'Limpar filtros' });
    expect(
      screen.getByRole('heading', { name: 'Nenhuma conversa encontrada' }),
    ).not.toBeNull();
    expect(
      screen.getByText('Tente outra busca ou limpe os filtros.'),
    ).not.toBeNull();
    await user.click(clearButton);
    expect(navigation.push).toHaveBeenCalledWith(
      '/conversas/conversation-1?envio=run-1',
      { scroll: false },
    );
    expect(screen.getByTestId('open-thread')).not.toBeNull();
    expect(threadMount).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('link', { name: 'Ver conexão do WhatsApp' }),
    ).toBeNull();
  });

  it('offers WhatsApp settings only when the user can manage WhatsApp', () => {
    const renderEmpty = (canManageWhatsApp: boolean) =>
      render(
        <ConversationList
          canManageWhatsApp={canManageWhatsApp}
          filters={{ f: 'all', inbox: 'sales' }}
          now={Date.now()}
          rows={[]}
          selectedId={null}
        />,
      );

    const { unmount } = renderEmpty(true);

    expect(
      screen.getByRole('heading', { name: 'Nenhuma conversa ainda' }),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Ver conexão do WhatsApp' })
        .getAttribute('href'),
    ).toBe('/ajustes/whatsapp');

    unmount();
    renderEmpty(false);

    expect(
      screen.queryByRole('link', { name: 'Ver conexão do WhatsApp' }),
    ).toBeNull();
  });
});
