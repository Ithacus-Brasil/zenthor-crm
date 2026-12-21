// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import { StageMoveRules } from './stage-move-rules';

const { notifyError, notifySuccess, refresh, saveStageMoveRuleAction } =
  vi.hoisted(() => ({
    notifyError: vi.fn(),
    notifySuccess: vi.fn(),
    refresh: vi.fn(),
    saveStageMoveRuleAction: vi.fn(),
  }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: notifyError, success: notifySuccess },
}));

vi.mock('@/app/(app)/ajustes/pipeline-actions', () => ({
  saveStageMoveRuleAction,
}));

type StageFixture = {
  id: string;
  name: string;
  phase: 'presales' | 'sales';
  position: number;
  system_kind: string | null;
  active: boolean;
};

const stages: StageFixture[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Novo lead',
    phase: 'presales' as const,
    position: 1,
    system_kind: 'new_lead',
    active: true,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'IA atendendo',
    phase: 'presales' as const,
    position: 2,
    system_kind: 'ai_handling',
    active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Qualificado',
    phase: 'presales' as const,
    position: 3,
    system_kind: 'qualified',
    active: true,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Desqualificado',
    phase: 'presales' as const,
    position: 4,
    system_kind: 'disqualified',
    active: true,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    name: 'Em negociação',
    phase: 'sales' as const,
    position: 1,
    system_kind: 'negotiating',
    active: true,
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    name: 'Etapa customizada',
    phase: 'sales' as const,
    position: 2,
    system_kind: null,
    active: true,
  },
  {
    id: '77777777-7777-4777-8777-777777777777',
    name: 'Visita agendada',
    phase: 'sales' as const,
    position: 3,
    system_kind: 'visit_scheduled',
    active: true,
  },
  {
    id: '88888888-8888-4888-8888-888888888888',
    name: 'Fechamento',
    phase: 'sales' as const,
    position: 4,
    system_kind: 'attended',
    active: true,
  },
  {
    id: '99999999-9999-4999-8999-999999999999',
    name: 'Ganho',
    phase: 'sales' as const,
    position: 5,
    system_kind: 'won',
    active: true,
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    name: 'Perdido',
    phase: 'sales' as const,
    position: 6,
    system_kind: 'lost',
    active: true,
  },
];

const rules = [
  'new_contact',
  'ai_start',
  'ai_handoff',
  'visit_scheduled',
  'visit_attended',
  'visit_cancelled',
].map((rule_key) => ({ rule_key, stage_id: null }));

function renderRules(
  canEditSettings = true,
  stageRows: StageFixture[] = stages,
) {
  return render(
    <StageMoveRules
      canEditSettings={canEditSettings}
      rules={rules}
      stages={stageRows}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  saveStageMoveRuleAction.mockResolvedValue({ ok: true });
});

afterEach(() => cleanup());

describe('StageMoveRules', () => {
  it('renders both groups, fixed live stage names, and the dynamic reminder note', () => {
    renderRules();

    expect(screen.getByRole('heading', { name: 'Pré-vendas' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Vendas' })).toBeTruthy();
    expect(screen.getByText('Qualificado')).toBeTruthy();
    expect(screen.getByText('Desqualificado')).toBeTruthy();
    expect(screen.getByText('Ganho')).toBeTruthy();
    expect(screen.getAllByText('Perdido')).toHaveLength(2);
    expect(screen.getAllByText('Fixo')).toHaveLength(5);
    expect(
      screen.getByText(
        'Lembretes de negociação (M9) só rodam nas etapas Em negociação e Fechamento.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Mesma regra da linha acima')).toBeTruthy();
    expect(
      screen.getByText('Só move cards que ainda estão em pré-vendas.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Só move se o card ainda estiver na etapa de visita marcada.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Novo lead')).toBeTruthy();
  });

  it('saves a selected stage', async () => {
    const user = userEvent.setup();
    renderRules();

    await user.click(
      screen.getByRole('combobox', {
        name: ptBR.settings.pipeline.automaticMoves.rows.aiStart,
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Novo lead' }));

    await waitFor(() =>
      expect(saveStageMoveRuleAction).toHaveBeenCalledWith(
        'ai_start',
        '11111111-1111-4111-8111-111111111111',
      ),
    );
    expect(notifySuccess).toHaveBeenCalledWith(
      ptBR.settings.pipeline.automaticMoves.saved,
    );
  });

  it('reverts a selection and shows a toast when saving fails', async () => {
    const user = userEvent.setup();
    saveStageMoveRuleAction.mockResolvedValueOnce({
      error: ptBR.settings.pipeline.automaticMoves.saveError,
    });
    renderRules();

    const picker = screen.getByRole('combobox', {
      name: ptBR.settings.pipeline.automaticMoves.rows.aiStart,
    });
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: 'Novo lead' }));

    await waitFor(() =>
      expect(picker.textContent).toContain('Padrão (IA atendendo)'),
    );
    expect(notifyError).toHaveBeenCalledWith(
      ptBR.settings.pipeline.automaticMoves.saveError,
    );
  });

  it('disables pickers without settings.edit', () => {
    renderRules(false);

    expect(
      screen.getByRole('combobox', {
        name: ptBR.settings.pipeline.automaticMoves.rows.aiStart,
      }),
    ).toHaveProperty('disabled', true);
  });

  it('filters presales stages positioned after the qualified stage', async () => {
    const user = userEvent.setup();
    const laterStage = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      name: 'Etapa posterior',
      phase: 'presales' as const,
      position: 5,
      system_kind: null,
      active: true,
    };
    renderRules(true, [...stages, laterStage]);

    for (const label of [
      ptBR.settings.pipeline.automaticMoves.rows.newContact,
      ptBR.settings.pipeline.automaticMoves.rows.aiStart,
    ]) {
      await user.click(screen.getByRole('combobox', { name: label }));
      expect(
        await screen.findByRole('option', { name: 'Novo lead' }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('option', { name: laterStage.name }),
      ).toBeNull();
      await user.keyboard('{Escape}');
    }
  });
});
