// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@/test-utils';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PipelineBoard } from './pipeline-board';
import type { OpeningHours } from '@zenthor/core';
import type { PipelineData } from '@/lib/pipeline/page-data';
import type { VisitDialogData } from '@/lib/agenda/page-data';

const mocks = vi.hoisted(() => ({
  move: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  scheduleVisit: vi.fn(),
  rescheduleVisit: vi.fn(),
  searchVisitContacts: vi.fn(),
}));

let resizeObserverCallback: ResizeObserverCallback | null = null;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));

vi.mock('@/app/(app)/pipeline/actions', () => ({
  markLostAction: vi.fn(),
  markWonAction: vi.fn(),
  moveContactStageAction: mocks.move,
}));

vi.mock('@/app/(app)/agenda/actions', () => ({
  cancelVisitAction: vi.fn(),
  confirmVisitAction: vi.fn(),
  markVisitAttendedAction: vi.fn(),
  markVisitNoShowAction: vi.fn(),
  rescheduleVisitAction: mocks.rescheduleVisit,
  scheduleVisitAction: mocks.scheduleVisit,
  searchVisitContactsAction: mocks.searchVisitContacts,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const channel = {
      on: vi.fn(function (this: unknown) {
        return this;
      }),
      subscribe: vi.fn(),
    };
    return {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(),
    };
  },
}));

vi.mock('./won-dialog', () => ({
  WonDialog: ({ open }: { open: boolean }) =>
    open ? <div>Won dialog test</div> : null,
}));

vi.mock('./lost-dialog', () => ({
  LostDialog: ({
    onOpenChange,
    open,
  }: {
    onOpenChange: (open: boolean) => void;
    open: boolean;
  }) =>
    open ? (
      <div>
        <div>Lost dialog test</div>
        <button onClick={() => onOpenChange(false)} type="button">
          Cancelar perda
        </button>
      </div>
    ) : null,
}));

const contactId = '550e8400-e29b-41d4-a716-446655440000';
const stages = [
  {
    id: 'stage-new',
    name: 'Novo lead',
    phase: 'sales',
    position: 1,
    system_kind: 'new_lead',
  },
  {
    id: 'stage-qualified',
    name: 'Qualificado',
    phase: 'sales',
    position: 2,
    system_kind: 'qualified',
  },
  {
    id: 'stage-won',
    name: 'Ganho',
    phase: 'sales',
    position: 3,
    system_kind: 'won',
  },
  {
    id: 'stage-lost',
    name: 'Perdido',
    phase: 'sales',
    position: 4,
    system_kind: 'lost',
  },
] as const;

const data: PipelineData = {
  header: {
    visitsThisWeek: 0,
    salesTarget: null,
  },
  timeAlerts: { qualifiedMinutes: 30, unansweredMinutes: 30 },
  phase: 'vendas',
  canViewAll: false,
  filters: {},
  stages: stages.map((stage) => ({ ...stage, phase: stage.phase as 'sales' })),
  openCards: [
    {
      id: contactId,
      nextAction: null,
      name: 'Ana Costa',
      phone: '+5511999999999',
      stageId: 'stage-new',
      stageEnteredAt: null,
      assigneeKind: 'none',
      assigneeName: null,
      sourceLabel: null,
      modelId: null,
      model: null,
      conversation: null,
    },
  ],
  openCount: 1,
  reachedOpenLimit: false,
  wonCards: [],
  salesThisMonthCount: 0,
  lostReasonCounts: [],
  lostStageId: 'stage-lost',
  products: [],
  lostReasons: [],
  profileOptions: [],
  tagOptions: [],
};

const openingHours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];
const visitDialogData: VisitDialogData = {
  canReassign: false,
  canScheduleUnassigned: false,
  currentUserId: 'user-1',
  holidays: [],
  hours: openingHours,
  m5At: '08:00',
  m5Enabled: true,
  profiles: [{ id: 'user-1', fullName: 'Ana Costa' }],
  products: [],
};

function boardElement(boardData: PipelineData = data, canClaim = false) {
  return (
    <PipelineBoard
      canClaim={canClaim}
      data={boardData}
      visitDialogData={visitDialogData}
    />
  );
}

function renderBoard(boardData: PipelineData = data, canClaim = false) {
  return render(boardElement(boardData, canClaim));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

beforeEach(() => {
  resizeObserverCallback = null;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        resizeObserverCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('PipelineBoard', () => {
  it('shows a qualified time alert when the 30-second clock crosses the threshold', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-12T12:00:00.000Z'));
    const stageEnteredAt = new Date(Date.now() - 29 * 60_000).toISOString();
    renderBoard({
      ...data,
      openCards: [
        {
          ...data.openCards[0]!,
          stageId: 'stage-qualified',
          stageEnteredAt,
        },
      ],
    });

    expect(screen.queryByText('Parado há 29 min')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.queryByText('Parado há 29 min')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(30_001);
    });
    expect(screen.getByText('Parado há 30 min')).not.toBeNull();
    expect(screen.queryByText('0 dias parado')).toBeNull();
  });

  it('renders compact empty states without removing a lead column drop target', async () => {
    mocks.move.mockResolvedValue({ ok: true });
    renderBoard();

    const emptyStage = screen.getByRole('region', { name: 'Qualificado' });
    const emptyState = emptyStage.querySelector(
      '[data-slot="empty-state"]',
    ) as HTMLElement;
    const wonStage = screen.getByRole('region', { name: 'Ganho' });
    const wonEmptyState = wonStage.querySelector(
      '[data-slot="empty-state"]',
    ) as HTMLElement;
    const card = screen
      .getByRole('link', { name: /Ana Costa/ })
      .closest('[data-slot="lead-card"]');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      getData: vi.fn(() => contactId),
      setData: vi.fn(),
    };

    expect(emptyState.dataset.size).toBe('compact');
    expect(emptyState.className).not.toContain('flex-1');
    expect(emptyState.className).not.toContain('border');
    expect(emptyStage.className).toContain('flex-1');
    expect(wonEmptyState.className).not.toContain('flex-1');
    expect(wonEmptyState.className).not.toContain('border');
    expect(
      screen.getAllByRole('heading', { name: 'Nenhum lead' }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText('Arraste um card para cá.').length,
    ).toBeGreaterThan(0);

    fireEvent.dragStart(card as HTMLElement, { dataTransfer });
    fireEvent.drop(emptyStage, { dataTransfer });

    await waitFor(() =>
      expect(mocks.move).toHaveBeenCalledWith(contactId, 'stage-qualified'),
    );
  });

  it('keeps filters in the header and uses the compact summary and neutral columns', () => {
    renderBoard();

    const title = screen.getByRole('heading', { name: 'Pipeline' });
    expect(title.classList.contains('text-page-title')).toBe(true);
    const header = title.closest('header');
    expect(header?.querySelector('form')).not.toBeNull();
    expect(header?.querySelector('a[href="/contatos/novo"]')).not.toBeNull();

    const summary = screen.getByRole('region', {
      name: 'Resumo do pipeline',
    });
    expect(summary.textContent).toContain('1 negócio aberto');
    expect(summary.textContent).toContain('0 vendas no mês');
    expect(summary.textContent).not.toContain('·');

    const regularStage = screen.getByRole('region', { name: 'Novo lead' });
    expect(regularStage.className).toContain('min-w-pipeline-column');
    expect(regularStage.className).toContain('bg-faixa/45');
    expect(regularStage.querySelector('h2 .size-2')).toBeNull();

    const wonStage = screen.getByRole('region', { name: 'Ganho' });
    expect(wonStage.className).toContain('min-w-pipeline-column');
    expect(wonStage.className).toContain('bg-faixa/45');
    expect(wonStage.querySelector('header .bg-verde')).not.toBeNull();
    // Ganho has no "+" button, but its header keeps the same fixed height.
    expect(wonStage.querySelector('a[aria-label^="Novo lead em"]')).toBeNull();
    expect(wonStage.querySelector('header')?.className).toBe(
      regularStage.querySelector('header')?.className,
    );
    expect(regularStage.querySelector('header')?.className).toContain('h-6');

    const lostStage = screen.getByRole('region', { name: 'Perdido' });
    expect(lostStage.parentElement?.className).toContain(
      'w-pipeline-lost-column',
    );
    expect(lostStage.textContent).toContain(
      'Motivo é obrigatório ao marcar perdido.',
    );
    expect(
      screen
        .getByRole('link', { name: /Lista de retomada/ })
        .getAttribute('href'),
    ).toBe('/contatos?etapa=stage-lost');
  });

  it('puts the title, phase switch, search, filters and Novo lead on one row', () => {
    renderBoard();

    const header = screen
      .getByRole('heading', { name: 'Pipeline' })
      .closest('header');
    const filterRow = screen.getByTestId('pipeline-filter-row');
    expect(filterRow.parentElement).toBe(header);
    expect(header?.className).toContain('items-center');
    expect(
      header?.querySelector('[data-slot="segmented-control"]'),
    ).not.toBeNull();
    for (const name of ['Origem', 'Modelo', 'Etiqueta']) {
      const trigger = screen.getByRole('combobox', { name });
      expect(trigger.className).toContain('h-10');
      expect(trigger.className).toContain('bg-branco');
      expect(trigger.className).not.toContain('h-9');
    }
  });

  it('jumps between board columns from the phone stage chips', async () => {
    const user = userEvent.setup();
    const scrollTo = vi.fn();
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo;
    try {
      renderBoard();

      const chips = within(
        screen.getByRole('navigation', { name: 'Etapas do pipeline' }),
      ).getAllByRole('button');
      expect(chips.map((chip) => chip.textContent)).toEqual([
        'Novo lead1',
        'Qualificado0',
        'Ganho0',
        'Perdido0',
      ]);
      expect(chips[0]?.getAttribute('aria-current')).toBe('true');

      await user.click(chips[2] as HTMLElement);

      expect(chips[2]?.getAttribute('aria-current')).toBe('true');
      expect(chips[0]?.getAttribute('aria-current')).toBeNull();
      expect(scrollTo).toHaveBeenCalled();
      const board = screen.getByLabelText('Colunas do pipeline');
      expect(
        board.querySelectorAll(':scope > [data-board-column]'),
      ).toHaveLength(4);
    } finally {
      HTMLElement.prototype.scrollTo = originalScrollTo;
    }
  });

  it('lists lost reasons with their monthly counts', () => {
    renderBoard({
      ...data,
      lostReasonCounts: [
        { id: 'reason-price', label: 'Preço', position: 1, count: 4 },
        {
          id: 'reason-silent',
          label: 'Parou de responder',
          position: 2,
          count: 3,
        },
      ],
    });

    const lostStage = screen.getByRole('region', { name: 'Perdido' });
    const reasons = screen.getAllByRole('listitem');
    expect(lostStage.querySelector('h2')?.textContent).toBe('Perdido7');
    expect(reasons.map((item) => item.textContent)).toEqual([
      'Preço4',
      'Parou de responder3',
    ]);
  });

  it('collapses overflowing filters and re-expands when the remembered width fits', async () => {
    const user = userEvent.setup();
    let rowWidth = 600;
    const rect = (width: number) =>
      ({
        x: 0,
        y: 0,
        width,
        height: 40,
        top: 0,
        right: width,
        bottom: 40,
        left: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const { rerender } = renderBoard({
      ...data,
      canViewAll: true,
      filters: { responsavel: 'user-1', origem: 'seeds' },
      profileOptions: [{ id: 'user-1', full_name: 'Ana Costa' }],
    });

    const row = screen.getByTestId('pipeline-filter-row');
    const search = screen.getByTestId('pipeline-search');
    const inlineFilters = screen.getByTestId('pipeline-inline-filters');
    vi.spyOn(search, 'getBoundingClientRect').mockReturnValue(rect(200));
    vi.spyOn(inlineFilters, 'getBoundingClientRect').mockReturnValue(rect(600));
    Object.defineProperty(row, 'clientWidth', {
      configurable: true,
      value: rowWidth,
    });

    act(() => resizeObserverCallback?.([], {} as ResizeObserver));

    const filtersButton = await screen.findByRole('button', {
      name: /Filtros/,
    });
    expect(screen.queryByTestId('pipeline-inline-filters')).toBeNull();
    expect(screen.getByTestId('pipeline-active-filter-count').textContent).toBe(
      '2',
    );
    await user.click(filtersButton);
    expect(
      screen.getByRole('dialog', { name: 'Filtros do pipeline' }),
    ).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Origem' })).not.toBeNull();

    rerender(
      boardElement({
        ...data,
        canViewAll: true,
        filters: {},
        profileOptions: [{ id: 'user-1', full_name: 'Ana Costa' }],
      }),
    );
    expect(screen.queryByTestId('pipeline-active-filter-count')).toBeNull();

    rowWidth = 812;
    Object.defineProperty(row, 'clientWidth', {
      configurable: true,
      value: rowWidth,
    });
    act(() => resizeObserverCallback?.([], {} as ResizeObserver));

    await waitFor(() =>
      expect(screen.getByTestId('pipeline-inline-filters')).not.toBeNull(),
    );
    // Only the phone-sized menu remains, hidden from sm up.
    expect(
      screen.getByRole('button', { name: /Filtros/ }).parentElement?.className,
    ).toContain('sm:hidden');
    expect(screen.getByTestId('pipeline-inline-filters').className).toContain(
      'max-sm:hidden',
    );
  });

  it('hides the responsible filter without contacts.view_all', async () => {
    const user = userEvent.setup();
    const { rerender } = renderBoard();
    expect(screen.queryByRole('combobox', { name: 'Responsável' })).toBeNull();

    rerender(
      boardElement({
        ...data,
        canViewAll: true,
        profileOptions: [
          {
            id: '550e8400-e29b-41d4-a716-446655440010',
            full_name: 'Marina Vendas',
          },
        ],
      }),
    );
    await user.click(screen.getByRole('combobox', { name: 'Responsável' }));
    expect(
      screen.getByRole('option', { name: 'Marina Vendas' }),
    ).not.toBeNull();
  });

  it('uses full product labels in the Modelo filter', async () => {
    const user = userEvent.setup();
    renderBoard({
      ...data,
      products: [
        {
          id: '550e8400-e29b-41d4-a716-446655440001',
          brand: 'Zenth',
          model: 'ZTX',
          version: 'Premium',
          price: 10000,
          variants: [],
        },
        {
          id: '550e8400-e29b-41d4-a716-446655440006',
          brand: 'Zenth',
          model: 'ZTX',
          version: 'Sport',
          price: 10000,
          variants: [],
        },
      ],
    });

    await user.click(screen.getByRole('combobox', { name: 'Modelo' }));

    expect(
      screen.getByRole('option', { name: 'Zenth ZTX Premium' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('option', { name: 'Zenth ZTX Sport' }),
    ).not.toBeNull();
  });

  it('opens a fixed-contact visit dialog from the lead card menu', async () => {
    const user = userEvent.setup();
    renderBoard(data, true);

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(screen.getByRole('button', { name: 'Agendar visita' }));

    expect(
      screen.getByRole('heading', { name: 'Agendar visita' }),
    ).not.toBeNull();
    expect(screen.getByRole('dialog').textContent).toContain('Ana Costa');
  });

  it('hides visit scheduling for an unassigned card without claim access', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByLabelText('Mover para'));

    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });

  it('keeps a Won card without the visit scheduling menu', () => {
    const wonCard = {
      ...data.openCards[0]!,
      stageId: 'stage-won',
      wonDateLabel: '14/12',
    };
    renderBoard({
      ...data,
      openCards: [],
      openCount: 0,
      wonCards: [wonCard],
    });

    const wonStage = screen.getByRole('region', { name: 'Ganho' });
    expect(wonStage.querySelector('[aria-label="Mover para"]')).toBeNull();
  });

  it('keeps dragging to Visita agendada as a plain stage move', async () => {
    mocks.move.mockResolvedValue({ ok: true });
    const pipelineData = {
      ...data,
      stages: [
        ...data.stages,
        {
          id: 'stage-visit',
          name: 'Visita agendada',
          phase: 'sales' as const,
          position: 5,
          system_kind: 'visit_scheduled' as const,
        },
      ],
    };
    renderBoard(pipelineData);
    const card = screen
      .getByRole('link', { name: /Ana Costa/ })
      .closest('[data-slot="lead-card"]');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      getData: vi.fn(() => contactId),
      setData: vi.fn(),
    };

    fireEvent.dragStart(card as HTMLElement, { dataTransfer });
    fireEvent.drop(screen.getByRole('region', { name: 'Visita agendada' }), {
      dataTransfer,
    });

    await waitFor(() =>
      expect(mocks.move).toHaveBeenCalledWith(contactId, 'stage-visit'),
    );
    expect(
      screen.queryByRole('heading', { name: 'Agendar visita' }),
    ).toBeNull();
  });

  it('opens the won dialog from the stage menu', async () => {
    const user = userEvent.setup();
    renderBoard();

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(screen.getByRole('button', { name: 'Marcar como ganho' }));

    expect(screen.getByText('Won dialog test')).not.toBeNull();
  });

  it('reverts an optimistic stage move and shows an error banner', async () => {
    mocks.move.mockResolvedValue({
      error: 'Não foi possível mover o negócio.',
    });
    renderBoard();
    const card = screen
      .getByRole('link', { name: /Ana Costa/ })
      .closest('[data-slot="lead-card"]');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      getData: vi.fn(() => contactId),
      setData: vi.fn(),
    };

    expect(card).not.toBeNull();
    fireEvent.dragStart(card as HTMLElement, { dataTransfer });
    fireEvent.drop(screen.getByRole('region', { name: 'Qualificado' }), {
      dataTransfer,
    });

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Não foi possível mover o negócio.',
      ),
    );
    expect(
      screen
        .getByRole('region', { name: 'Novo lead' })
        .querySelector('[data-slot="lead-card"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('region', { name: 'Qualificado' })
        .querySelector('[data-slot="lead-card"]'),
    ).toBeNull();
  });

  it('keeps the card in place when the lost dialog is cancelled', async () => {
    const user = userEvent.setup();
    renderBoard();
    const card = screen
      .getByRole('link', { name: /Ana Costa/ })
      .closest('[data-slot="lead-card"]');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      getData: vi.fn(() => contactId),
      setData: vi.fn(),
    };

    fireEvent.dragStart(card as HTMLElement, { dataTransfer });
    fireEvent.drop(screen.getByRole('region', { name: 'Perdido' }), {
      dataTransfer,
    });
    expect(screen.getByText('Lost dialog test')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancelar perda' }));
    expect(
      screen
        .getByRole('region', { name: 'Novo lead' })
        .querySelector('[data-slot="lead-card"]'),
    ).not.toBeNull();
  });

  it('shows visits this week and the monthly sales target in the summary', () => {
    renderBoard({
      ...data,
      header: { visitsThisWeek: 12, salesTarget: 30 },
      salesThisMonthCount: 9,
    });

    const summary = screen.getByRole('region', {
      name: 'Resumo do pipeline',
    });
    expect(summary.textContent).toContain('12 visitas nesta semana');
    expect(summary.textContent).toContain('9 de 30 vendas no mês');
  });

  it('uses singular copy and hides a missing sales target', () => {
    renderBoard({
      ...data,
      header: { visitsThisWeek: 1, salesTarget: null },
      salesThisMonthCount: 1,
    });

    const summary = screen.getByRole('region', {
      name: 'Resumo do pipeline',
    });
    expect(summary.textContent).toContain('1 visita nesta semana');
    expect(summary.textContent).toContain('1 venda no mês');
    expect(summary.textContent).not.toContain(' de ');
  });

  it('hides visits and sales in the pre-sales phase', () => {
    renderBoard({
      ...data,
      phase: 'pre-vendas',
      header: { visitsThisWeek: 4, salesTarget: 30 },
    });

    const summary = screen.getByRole('region', {
      name: 'Resumo do pipeline',
    });
    expect(summary.textContent).not.toContain('visitas nesta semana');
    expect(summary.textContent).not.toContain('vendas no mês');
  });

  it('shows the card next action from tasks and visits', () => {
    const baseCard = data.openCards[0]!;
    renderBoard({
      ...data,
      openCards: [
        {
          ...baseCard,
          nextAction: { kind: 'visit', at: '2030-01-07T13:00:00.000Z' },
        },
        {
          ...baseCard,
          id: 'c0000000-0000-4000-8000-000000000002',
          name: 'Bruno Lima',
          nextAction: {
            kind: 'task',
            at: '2026-01-05T13:00:00.000Z',
            title: 'Ligar para o cliente',
            overdue: true,
          },
        },
        {
          ...baseCard,
          id: 'c0000000-0000-4000-8000-000000000003',
          name: 'Carla Souza',
          nextAction: null,
        },
      ],
      openCount: 3,
    });

    expect(screen.getByText('Visita seg, 07/01, 10h')).not.toBeNull();
    const overdue = screen.getByText('Ligar para o cliente · atrasada');
    expect(overdue.closest('[data-tone]')?.getAttribute('data-tone')).toBe(
      'alert',
    );
    expect(screen.getAllByText('Sem mensagens').length).toBe(1);
  });
  it('sends a qualified pre-sales lead to the first sales stage', async () => {
    mocks.move.mockResolvedValue({ ok: true });
    const presalesData: PipelineData = {
      ...data,
      phase: 'pre-vendas',
      stages: [
        {
          id: 'stage-new',
          name: 'Novo lead',
          phase: 'presales',
          position: 1,
          system_kind: 'new_lead',
        },
        {
          id: 'stage-qualified',
          name: 'Qualificado',
          phase: 'presales',
          position: 2,
          system_kind: 'qualified',
        },
        {
          id: 'stage-negotiation',
          name: 'Em negociação',
          phase: 'sales',
          position: 3,
          system_kind: null,
        },
        {
          id: 'stage-lost',
          name: 'Perdido',
          phase: 'sales',
          position: 4,
          system_kind: 'lost',
        },
      ] as PipelineData['stages'],
      openCards: [
        {
          ...data.openCards[0]!,
          stageId: 'stage-qualified',
          stageEnteredAt: '2026-12-20T10:00:00.000Z',
        },
        {
          ...data.openCards[0]!,
          id: '550e8400-e29b-41d4-a716-446655440001',
          name: 'Bruno Lima',
          stageId: 'stage-qualified',
          stageEnteredAt: '2026-12-21T10:00:00.000Z',
        },
      ],
      openCount: 2,
    };
    renderBoard(presalesData);

    const qualified = screen.getByRole('region', { name: 'Qualificado' });
    const names = Array.from(qualified.querySelectorAll('h3')).map(
      (heading) => heading.textContent,
    );
    expect(names).toEqual(['Bruno Lima', 'Ana Costa']);
    const sendZone = screen.getByRole('region', { name: 'Enviar para vendas' });
    expect(sendZone.textContent).toContain('Em negociação');
    // "Enviar para vendas" and "Perdido" share one column, stacked.
    expect(screen.getByRole('region', { name: 'Perdido' }).parentElement).toBe(
      sendZone.parentElement,
    );

    const [sendButton] = within(qualified).getAllByRole('button', {
      name: 'Enviar para vendas',
    });
    await act(async () => {
      fireEvent.click(sendButton!);
      await Promise.resolve();
    });

    expect(mocks.move).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440001',
      'stage-negotiation',
    );
  });
});
