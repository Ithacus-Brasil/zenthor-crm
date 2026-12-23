// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpeningHours } from '@zenthor/core';
import type { AgendaPageData, AgendaVisit } from '@/lib/agenda/page-data';
import { AgendaClient } from './agenda-client';

const mocks = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  return {
    channel,
    client: {
      channel: vi.fn(),
      removeChannel: vi.fn(),
    },
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    refresh: mocks.refresh,
    replace: mocks.replace,
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mocks.client,
}));

const hours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

const visit = {
  id: 'visit-1',
  contact_id: 'contact-1',
  seller_id: 'seller-1',
  product_id: null,
  starts_at: '2026-12-15T12:00:00.000Z',
  duration_min: 60,
  status: 'scheduled',
  confirmed_at: null,
  notes: null,
  cancel_reason: null,
  contact: {
    assigneeUserId: 'seller-1',
    conversationId: null,
    id: 'contact-1',
    modelInterestId: null,
    name: 'Lucas Ferreira',
    phone: null,
  },
  productModel: 'ZTR',
  scheduledMessages: [],
  sellerName: 'Eduardo',
} satisfies AgendaVisit;

function pageData(
  state: Partial<AgendaPageData['state']> = {},
  visits: AgendaVisit[] = [],
) {
  return {
    canReassign: true,
    canScheduleUnassigned: true,
    currentUserId: 'seller-1',
    holidays: [],
    hours,
    m5At: '08:00',
    m5Enabled: true,
    profiles: [{ id: 'seller-1', fullName: 'Eduardo' }],
    products: [],
    state: { date: '2026-12-16', seller: 'todos', view: 'week', ...state },
    visits,
  } as unknown as AgendaPageData;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T15:00:00.000Z'));
  mocks.channel.on.mockReturnValue(mocks.channel);
  mocks.channel.subscribe.mockReturnValue(mocks.channel);
  mocks.client.channel.mockReturnValue(mocks.channel);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('AgendaClient header', () => {
  it('keeps the title, period navigation and actions on one header row', () => {
    render(<AgendaClient data={pageData()} />);

    const header = screen
      .getByRole('heading', { name: 'Agenda' })
      .closest('header');
    expect(header?.className).toContain('items-center');
    expect(header?.className).toContain('justify-between');
    expect(header?.textContent).toContain('14 a 19 de dezembro de 2026');

    const seller = screen.getByRole('combobox', { name: 'Vendedor' });
    expect(header?.contains(seller)).toBe(true);
    expect(seller.className).toContain('h-10');
    expect(seller.className).toContain('bg-branco');
    expect(seller.className).not.toContain('h-9');

    expect(
      header?.querySelector('[data-slot="segmented-control"]'),
    ).not.toBeNull();
    const create = screen.getByRole('button', { name: 'Agendar visita' });
    expect(header?.contains(create)).toBe(true);
    expect(create.querySelector('svg')).toBeNull();

    for (const name of ['Período anterior', 'Próximo período']) {
      expect(screen.getByRole('button', { name }).className).toContain('h-8');
    }
  });

  it('offers a Hoje shortcut only when the period does not contain today', () => {
    const { rerender } = render(<AgendaClient data={pageData()} />);
    expect(screen.queryByRole('button', { name: 'Hoje' })).toBeNull();

    rerender(<AgendaClient data={pageData({ date: '2026-12-23' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(mocks.push).toHaveBeenCalledWith(
      expect.stringContaining('data=2026-12-18'),
    );
    expect(mocks.push).toHaveBeenCalledWith(
      expect.stringContaining('visao=semana'),
    );
  });
});

describe('AgendaClient legend and empty period', () => {
  it('shows the four status swatches', () => {
    render(<AgendaClient data={pageData({}, [visit])} />);

    const legend = screen.getByRole('list', { name: 'Legenda de status' });
    const items = Array.from(legend.querySelectorAll('li'));
    expect(items.map((item) => item.textContent)).toEqual([
      'Confirmada',
      'Aguardando confirmação',
      'Compareceu',
      'Não veio',
    ]);
    expect(
      items.map((item) => item.querySelector('span')?.className ?? ''),
    ).toEqual([
      expect.stringContaining('bg-marinho'),
      expect.stringContaining('bg-faixa'),
      expect.stringContaining('bg-verde'),
      expect.stringContaining('bg-alerta'),
    ]);
    expect(screen.queryByText('Nenhuma visita nesta semana')).toBeNull();
  });

  it('shows a discreet note when the period has no visits', () => {
    render(<AgendaClient data={pageData()} />);

    const note = screen.getByRole('status');
    expect(note.textContent).toBe('Nenhuma visita nesta semana');
    expect(note.className).toContain('text-meta');
    expect(note.className).not.toContain('border-dashed');
  });
});

describe('AgendaClient on phones', () => {
  it('lists the week visits grouped by day for the phone layout', () => {
    render(<AgendaClient data={pageData({}, [visit])} />);

    const list = screen.getByTestId('agenda-list');
    const days = list.querySelectorAll('section');
    expect(
      Array.from(days).map((day) => day.getAttribute('aria-label')),
    ).toEqual([
      'Segunda, 14 de dezembro',
      'Terça, 15 de dezembro',
      'Quarta, 16 de dezembro',
      'Quinta, 17 de dezembro',
      'Sexta, 18 de dezembro',
      'Sábado, 19 de dezembro',
    ]);
    expect(
      days[1]?.querySelector('button[aria-label="Lucas Ferreira, 9h"]'),
    ).not.toBeNull();
    expect(days[1]?.textContent).toContain('ZTR · Eduardo');
    expect(days[4]?.textContent).toContain('Hoje');
    expect(days[0]?.textContent).toContain('Nenhuma visita');
  });

  it('opens on the Day view on a phone when the link picks no view', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    try {
      render(<AgendaClient data={pageData()} />);
      expect(mocks.replace).toHaveBeenCalledTimes(1);
      expect(mocks.replace.mock.calls[0]?.[0]).toContain('data=2026-12-16');
      expect(mocks.replace.mock.calls[0]?.[0]).not.toContain('visao=semana');
    } finally {
      window.matchMedia = original;
    }
  });
});
