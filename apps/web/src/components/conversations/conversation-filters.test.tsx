// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationFiltersToolbar } from './conversation-filters';

const { params, router } = vi.hoisted(() => ({
  params: { value: 'q=Mariana' },
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/conversas',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(params.value),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  params.value = 'q=Mariana';
});

describe('ConversationFiltersToolbar inbox control', () => {
  it('switches to Outros in the URL and shows its unread count', () => {
    render(
      <ConversationFiltersToolbar
        filters={{ f: 'all', inbox: 'sales', q: 'Mariana' }}
        otherUnreadCount={4}
        profiles={[]}
        stages={[]}
        unreadCount={2}
      />,
    );

    const otherInbox = screen.getByRole('radio', { name: 'Outros · 4' });
    fireEvent.click(otherInbox);

    expect(router.push).toHaveBeenCalledWith(
      '/conversas?q=Mariana&inbox=other',
      { scroll: false },
    );
  });

  it('clears the AI-only focus when opening Outros', () => {
    params.value = 'q=Mariana&f=ai';
    render(
      <ConversationFiltersToolbar
        filters={{ f: 'ai', inbox: 'sales', q: 'Mariana' }}
        otherUnreadCount={4}
        profiles={[]}
        stages={[]}
        unreadCount={2}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Outros · 4' }));

    expect(router.push).toHaveBeenCalledWith(
      '/conversas?q=Mariana&inbox=other',
      { scroll: false },
    );
  });

  it('omits the unread count when Outros has no unread messages', () => {
    render(
      <ConversationFiltersToolbar
        filters={{ f: 'all', inbox: 'sales' }}
        otherUnreadCount={0}
        profiles={[]}
        stages={[]}
        unreadCount={0}
      />,
    );

    expect(screen.getByRole('radio', { name: 'Outros' })).not.toBeNull();
    expect(screen.queryByRole('radio', { name: 'Outros · 0' })).toBeNull();
  });

  it('renders the header action next to the title', () => {
    render(
      <ConversationFiltersToolbar
        action={<button type="button">Nova conversa</button>}
        filters={{ f: 'all', inbox: 'sales' }}
        otherUnreadCount={0}
        profiles={[]}
        stages={[]}
        title="Conversas"
        unreadCount={0}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Conversas' })).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Nova conversa' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('radiogroup', { name: 'Caixa de entrada' }),
    ).not.toBeNull();
  });
});
