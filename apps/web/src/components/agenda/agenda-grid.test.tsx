// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpeningHours } from '@zenthor/core';
import { AgendaGrid } from './agenda-grid';
import type { AgendaPageData, AgendaVisit } from '@/lib/agenda/page-data';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const hours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

const data = {
  holidays: [],
  hours,
  state: { date: '2026-12-14', seller: 'todos', view: 'month' },
  visits: [],
} as unknown as AgendaPageData;

const mixedOpeningHours: OpeningHours = hours.map((day) =>
  day.weekday === 2 ? { ...day, opensAt: '10:00' } : day,
);

const earlyVisit = {
  id: 'visit-early',
  contact_id: 'contact-early',
  seller_id: 'seller-1',
  product_id: null,
  starts_at: '2026-12-14T12:00:00.000Z',
  duration_min: 60,
  status: 'scheduled',
  confirmed_at: null,
  notes: null,
  send_reminder_m6: false,
  cancel_reason: null,
  contact: {
    assigneeUserId: 'seller-1',
    conversationId: null,
    id: 'contact-early',
    modelInterestId: null,
    name: 'Early visit',
    phone: null,
  },
  productModel: null,
  scheduledMessages: [],
  sellerName: 'Ana Costa',
} satisfies AgendaVisit;

const lateVisit = {
  ...earlyVisit,
  id: 'visit-late',
  contact_id: 'contact-late',
  starts_at: '2026-12-19T18:30:00.000Z',
  contact: {
    ...earlyVisit.contact,
    id: 'contact-late',
    name: 'Late visit',
  },
} satisfies AgendaVisit;

function weekData(visits: AgendaVisit[]) {
  return {
    ...data,
    hours: mixedOpeningHours,
    state: { ...data.state, view: 'week' },
    visits,
  } as unknown as AgendaPageData;
}

const beforeOpeningHours = hours.map((day) =>
  day.closed
    ? day
    : {
        ...day,
        opensAt: '09:00' as const,
        closesAt: '18:00' as const,
      },
);
const outsideHoursVisit = {
  ...earlyVisit,
  id: 'visit-outside-hours',
  starts_at: '2026-12-14T10:00:00.000Z',
  contact_id: 'contact-outside-hours',
  contact: {
    ...earlyVisit.contact,
    id: 'contact-outside-hours',
    name: 'Outside hours',
  },
} satisfies AgendaVisit;

describe('AgendaGrid month actions', () => {
  it('reveals add-visit actions on hover or focus while keeping them focusable', () => {
    render(
      <AgendaGrid
        availableHeight={646}
        data={data}
        onJumpToDay={vi.fn()}
        onOpenVisit={vi.fn()}
        onSchedule={vi.fn()}
      />,
    );

    const addButton = screen.getByRole('button', {
      name: 'Agendar visita em Seg 14',
    });
    expect(addButton.className).toContain('opacity-0');
    expect(addButton.className).toContain('group-hover:opacity-100');
    expect(addButton.className).toContain('group-focus-within:opacity-100');
    expect(addButton.className).toContain('focus-visible:opacity-100');

    addButton.focus();
    expect(document.activeElement).toBe(addButton);
  });
});

describe('AgendaGrid time bounds', () => {
  it('keeps an outside-hours visit visible and clickable', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00.000Z'));
    const onOpenVisit = vi.fn();

    render(
      <AgendaGrid
        availableHeight={646}
        data={{
          ...weekData([outsideHoursVisit]),
          hours: beforeOpeningHours,
        }}
        onJumpToDay={vi.fn()}
        onOpenVisit={onOpenVisit}
        onSchedule={vi.fn()}
      />,
    );

    const visitButton = screen.getByRole('button', {
      name: 'Outside hours, 7h',
    });
    expect(visitButton.style.top).toBe('0px');
    fireEvent.click(visitButton);
    expect(onOpenVisit).toHaveBeenCalledWith(outsideHoursVisit);
  });

  it('uses opening-hour bounds and the computed scale for visit positions', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00.000Z'));
    const onOpenVisit = vi.fn();

    render(
      <AgendaGrid
        availableHeight={646}
        data={weekData([earlyVisit])}
        onJumpToDay={vi.fn()}
        onOpenVisit={onOpenVisit}
        onSchedule={vi.fn()}
      />,
    );

    const visitButton = screen.getByRole('button', { name: 'Early visit, 9h' });
    expect(screen.getByText('8h')).not.toBeNull();
    expect(visitButton.style.top).toBe('60px');
    fireEvent.click(visitButton);
    expect(onOpenVisit).toHaveBeenCalledWith(earlyVisit);
  });

  it('shades only closed hours without intercepting open-slot clicks', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T12:00:00.000Z'));
    const onSchedule = vi.fn();
    const { container } = render(
      <AgendaGrid
        availableHeight={646}
        data={weekData([earlyVisit, lateVisit])}
        onJumpToDay={vi.fn()}
        onOpenVisit={vi.fn()}
        onSchedule={onSchedule}
      />,
    );

    const tuesday = container.querySelector('[data-agenda-day="2026-12-15"]');
    const tuesdayClosedRanges = tuesday?.querySelectorAll(
      '[aria-label="Loja fechada"]',
    );
    const beforeOpenShade = tuesdayClosedRanges?.[0] as HTMLElement | undefined;
    expect(tuesdayClosedRanges).toHaveLength(1);
    expect(beforeOpenShade?.className).toContain('pointer-events-none');
    expect(beforeOpenShade?.style.top).toBe('0px');
    expect(beforeOpenShade?.style.height).toBe('120px');

    const saturday = container.querySelector('[data-agenda-day="2026-12-19"]');
    const saturdayClosedRanges = saturday?.querySelectorAll(
      '[aria-label="Loja fechada"]',
    );
    const afterCloseShade = saturdayClosedRanges?.[0] as
      HTMLElement | undefined;
    expect(saturdayClosedRanges).toHaveLength(1);
    expect(afterCloseShade?.style.top).toBe('240px');
    expect(afterCloseShade?.style.height).toBe('360px');
    fireEvent.click(beforeOpenShade!);
    expect(onSchedule).not.toHaveBeenCalled();
    const openSlot = tuesday?.querySelector(
      'button[aria-label="Agendar visita 10h"]',
    ) as HTMLButtonElement | null;
    const adjacentSlot = tuesday?.querySelector(
      'button[aria-label="Agendar visita 10h30"]',
    ) as HTMLButtonElement | null;
    expect(openSlot).not.toBeNull();
    expect(adjacentSlot).not.toBeNull();
    expect(
      Number.parseFloat(openSlot!.style.top) +
        Number.parseFloat(openSlot!.style.height),
    ).toBe(Number.parseFloat(adjacentSlot!.style.top));
    fireEvent.click(openSlot!);
    expect(onSchedule).toHaveBeenCalledWith('2026-12-15', '10:00');
  });
});

describe('AgendaGrid week look', () => {
  const awaitingVisit = {
    ...earlyVisit,
    id: 'visit-awaiting',
    starts_at: '2026-12-15T12:00:00.000Z',
    contact: { ...earlyVisit.contact, name: 'Awaiting' },
  } satisfies AgendaVisit;
  const statusVisits = [
    {
      ...earlyVisit,
      id: 'visit-confirmed',
      confirmed_at: '2026-12-10T10:00:00.000Z',
      contact: { ...earlyVisit.contact, name: 'Confirmed' },
    },
    awaitingVisit,
    {
      ...earlyVisit,
      id: 'visit-attended',
      starts_at: '2026-12-16T12:00:00.000Z',
      status: 'attended',
      contact: { ...earlyVisit.contact, name: 'Attended' },
    },
    {
      ...earlyVisit,
      id: 'visit-no-show',
      starts_at: '2026-12-17T12:00:00.000Z',
      status: 'no_show',
      contact: { ...earlyVisit.contact, name: 'No show' },
    },
  ] satisfies AgendaVisit[];

  function renderWeek(visits: AgendaVisit[]) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T15:00:00.000Z'));
    return render(
      <AgendaGrid
        availableHeight={646}
        data={{ ...weekData(visits), hours }}
        onJumpToDay={vi.fn()}
        onOpenVisit={vi.fn()}
        onSchedule={vi.fn()}
      />,
    );
  }

  function block(name: string) {
    return screen.getByRole('button', { name: `${name}, 9h` })
      .firstElementChild as HTMLElement;
  }

  it('colours visits by status without green text', () => {
    renderWeek(statusVisits);

    expect(block('Confirmed').className).toContain('bg-marinho');
    expect(block('Awaiting').className).toContain('bg-faixa');
    expect(block('Attended').className).toContain('bg-verde/12');
    expect(block('No show').className).toContain('bg-alerta/8');
    expect(block('No show').className).toContain('text-alerta');
    expect(
      block('Attended').querySelector('[aria-hidden="true"].bg-verde'),
    ).not.toBeNull();
    for (const name of ['Confirmed', 'Awaiting', 'Attended', 'No show']) {
      expect(block(name).outerHTML).not.toMatch(/\btext-verde\b/);
      expect(block(name).className).toContain('rounded-tag');
      expect(block(name).className).not.toContain('shadow-sm');
    }
  });

  it('uses one line for short visits and keeps text at 12px or more', () => {
    renderWeek([{ ...awaitingVisit, duration_min: 30 }]);

    const short = block('Awaiting');
    expect(short.className).toContain('items-center');
    expect(short.textContent).toBe('Awaiting9h');
    expect(short.innerHTML).not.toMatch(/text-(xs|2xs)/);
  });

  it('draws one header border, solid closed shading and no doubled edge', () => {
    const { container } = renderWeek([]);

    const monday = container.querySelector(
      '[data-agenda-day="2026-12-14"]',
    ) as HTMLElement;
    const lines = monday.querySelectorAll('.border-t');
    expect(lines).toHaveLength(9);
    expect((lines[0] as HTMLElement).style.top).toBe('60px');
    expect(monday.className).toContain('border-r');

    const saturday = container.querySelector(
      '[data-agenda-day="2026-12-19"]',
    ) as HTMLElement;
    expect(saturday.className).not.toContain('border-r');
    const closed = saturday.querySelector(
      '[aria-label="Loja fechada"]',
    ) as HTMLElement;
    expect(closed.className).toContain('bg-fundo');
    expect(closed.className).not.toContain('bg-fundo/');

    const today = container.querySelector('[aria-current="date"]');
    expect(today?.textContent).toBe('Sex 18Hoje');
  });
});
