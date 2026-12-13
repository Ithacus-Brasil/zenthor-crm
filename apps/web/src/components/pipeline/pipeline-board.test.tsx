// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PipelineBoard } from './pipeline-board';
import type { PipelineData } from '@/lib/pipeline/page-data';

const mocks = vi.hoisted(() => ({
  move: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));

vi.mock('@/app/(app)/pipeline/actions', () => ({
  markLostAction: vi.fn(),
  markWonAction: vi.fn(),
  moveContactStageAction: mocks.move,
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
  phase: 'vendas',
  canViewAll: false,
  filters: {},
  stages: stages.map((stage) => ({ ...stage, phase: stage.phase as 'sales' })),
  openCards: [
    {
      id: contactId,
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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('PipelineBoard', () => {
  it('keeps filters in the header and uses the compact summary and neutral columns', () => {
    render(<PipelineBoard data={data} />);

    const header = screen
      .getByRole('heading', { name: 'Pipeline' })
      .closest('header');
    expect(header?.querySelector('form')).not.toBeNull();
    expect(header?.querySelector('a[href="/contatos/novo"]')).not.toBeNull();

    const summary = screen.getByRole('region', {
      name: 'Resumo do pipeline',
    });
    expect(summary.textContent).toContain('1 negócio aberto');
    expect(summary.textContent).toContain('0 vendas no mês');
    expect(summary.textContent).not.toContain('·');

    const regularStage = screen.getByRole('region', { name: 'Novo lead' });
    expect(regularStage.className).toContain('min-w-[200px]');
    expect(regularStage.querySelector('h2 .size-2')).toBeNull();

    const wonStage = screen.getByRole('region', { name: 'Ganho' });
    expect(wonStage.className).toContain('min-w-[200px]');
    expect(wonStage.className).toContain('bg-faixa/60');
    expect(wonStage.querySelector('header .bg-verde')).not.toBeNull();

    const lostStage = screen.getByRole('region', { name: 'Perdido' });
    expect(lostStage.className).toContain('w-[200px]');
  });

  it('hides the responsible filter without contacts.view_all', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PipelineBoard data={data} />);
    expect(screen.queryByRole('combobox', { name: 'Responsável' })).toBeNull();

    rerender(
      <PipelineBoard
        data={{
          ...data,
          canViewAll: true,
          profileOptions: [
            {
              id: '550e8400-e29b-41d4-a716-446655440010',
              full_name: 'Marina Vendas',
            },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Responsável' }));
    expect(
      screen.getByRole('option', { name: 'Marina Vendas' }),
    ).not.toBeNull();
  });

  it('uses full product labels in the Modelo filter', async () => {
    const user = userEvent.setup();
    render(
      <PipelineBoard
        data={{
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
        }}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Modelo' }));

    expect(
      screen.getByRole('option', { name: 'Zenth ZTX Premium' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('option', { name: 'Zenth ZTX Sport' }),
    ).not.toBeNull();
  });

  it('opens the won dialog from the stage menu', async () => {
    const user = userEvent.setup();
    render(<PipelineBoard data={data} />);

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(screen.getByRole('button', { name: 'Marcar como ganho' }));

    expect(screen.getByText('Won dialog test')).not.toBeNull();
  });

  it('reverts an optimistic stage move and shows an error banner', async () => {
    mocks.move.mockResolvedValue({
      error: 'Não foi possível mover o negócio.',
    });
    render(<PipelineBoard data={data} />);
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
    render(<PipelineBoard data={data} />);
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
});
