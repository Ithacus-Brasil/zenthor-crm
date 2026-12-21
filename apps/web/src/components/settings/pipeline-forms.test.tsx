// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import { PipelineSettings } from './pipeline-forms';
import {
  reorderPipelineStagesAction,
  savePipelineAlertMinutesAction,
} from '@/app/(app)/ajustes/pipeline-actions';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/app/(app)/ajustes/pipeline-actions', () => ({
  addPipelineStageAction: vi.fn(),
  deletePipelineStageAction: vi.fn(),
  reorderPipelineStagesAction: vi.fn(),
  saveAutoLostDaysAction: vi.fn(),
  savePipelineAlertMinutesAction: vi.fn(),
  setPipelineStageActiveAction: vi.fn(),
  updatePipelineStageAction: vi.fn(),
}));

const stages = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Novo lead',
    phase: 'presales' as const,
    position: 1,
    system_kind: null,
    active: true,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Qualificado',
    phase: 'presales' as const,
    position: 2,
    system_kind: null,
    active: true,
  },
];

function getStageOrder(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>('ol [data-sortable-id]'),
  ).map((row) => {
    const input = row.querySelector('input');
    return input instanceof HTMLInputElement ? input.value : '';
  });
}

function stubStageRects(container: HTMLElement) {
  Array.from(
    container.querySelectorAll<HTMLElement>('ol [data-sortable-id]'),
  ).forEach((row, index) => {
    const top = index * 60;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
      bottom: top + 52,
      height: 52,
      left: 0,
      right: 600,
      top,
      width: 600,
      x: 0,
      y: top,
      toJSON: () => ({}),
    } as DOMRect);
  });
}

async function keyboardMoveFirstStageDown(container: HTMLElement) {
  stubStageRects(container);
  const handle = screen.getByRole('button', { name: 'Reordenar Novo lead' });

  handle.focus();
  fireEvent.keyDown(handle, { code: 'Space', key: ' ' });
  await waitFor(() => expect(handle.getAttribute('aria-pressed')).toBe('true'));
  fireEvent.keyDown(handle, { code: 'ArrowDown', key: 'ArrowDown' });
  fireEvent.keyDown(handle, { code: 'Space', key: ' ' });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PipelineSettings sortable stages', () => {
  it('does not offer deactivation or deletion for an active system stage', () => {
    render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        qualifiedAlertMinutes={30}
        stages={[{ ...stages[0]!, system_kind: 'system' }]}
        unansweredAlertMinutes={30}
      />,
    );

    expect(
      screen.queryByRole('button', { name: 'Ações para Novo lead' }),
    ).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Desativar' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
  });

  it('lets an inactive system stage be activated', async () => {
    const user = userEvent.setup();
    render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        qualifiedAlertMinutes={30}
        stages={[{ ...stages[0]!, active: false, system_kind: 'system' }]}
        unansweredAlertMinutes={30}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Ações para Novo lead' }),
    );

    expect(screen.getByRole('menuitem', { name: 'Ativar' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Desativar' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
  });

  it('submits the keyboard-reordered order', async () => {
    vi.mocked(reorderPipelineStagesAction).mockResolvedValue({ ok: true });
    const { container } = render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        qualifiedAlertMinutes={30}
        stages={stages}
        unansweredAlertMinutes={30}
      />,
    );

    await keyboardMoveFirstStageDown(container);

    await waitFor(() =>
      expect(reorderPipelineStagesAction).toHaveBeenCalledWith('presales', [
        stages[1]!.id,
        stages[0]!.id,
      ]),
    );
    expect(getStageOrder(container)).toEqual(['Qualificado', 'Novo lead']);
  });

  it('reverts the optimistic order when reordering fails', async () => {
    vi.mocked(reorderPipelineStagesAction).mockResolvedValue({
      error: 'Não foi possível reordenar as etapas.',
    });
    const { container } = render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        qualifiedAlertMinutes={30}
        stages={stages}
        unansweredAlertMinutes={30}
      />,
    );

    await keyboardMoveFirstStageDown(container);

    await waitFor(() =>
      expect(reorderPipelineStagesAction).toHaveBeenCalledOnce(),
    );
    await waitFor(() =>
      expect(getStageOrder(container)).toEqual(['Novo lead', 'Qualificado']),
    );
  });

  it('offers a 16px grip handle with a name-specific accessible label', () => {
    render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        qualifiedAlertMinutes={30}
        stages={stages}
        unansweredAlertMinutes={30}
      />,
    );

    const handle = screen.getByRole('button', {
      name: 'Reordenar Novo lead',
    });
    expect(handle).toBeTruthy();
    expect(handle.classList.contains('touch-none')).toBe(true);
    expect(handle.querySelector('svg')?.getAttribute('width')).toBe('16');
  });

  it('saves alert thresholds on blur and disables them without settings permission', async () => {
    const user = userEvent.setup();
    vi.mocked(savePipelineAlertMinutesAction).mockResolvedValue({ ok: true });
    const { rerender } = render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages={false}
        qualifiedAlertMinutes={30}
        stages={[]}
        unansweredAlertMinutes={45}
      />,
    );

    expect(screen.getByText('Alertas de tempo')).not.toBeNull();
    expect(
      screen.getByText(
        'Contado em tempo corrido, 24 horas por dia, sem considerar o horário da loja.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'O card em Qualificado fica vermelho com "Parado há …".',
      ),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'Quando a última mensagem do cliente em Vendas fica sem resposta, o card fica vermelho com "Sem resposta há …".',
      ),
    ).not.toBeNull();
    const qualified = screen.getByLabelText('Parado em Qualificado após');
    const unanswered = screen.getByLabelText('Sem resposta em Vendas após');
    expect(
      screen.getByText('Parado em Qualificado após', { selector: 'p' }),
    ).not.toBeNull();
    expect(
      screen.getByText('Sem resposta em Vendas após', { selector: 'p' }),
    ).not.toBeNull();
    expect(qualified.getAttribute('min')).toBe('1');
    expect(qualified.getAttribute('max')).toBe('10080');
    expect(unanswered.getAttribute('min')).toBe('1');
    expect(unanswered.getAttribute('max')).toBe('10080');

    await user.clear(qualified);
    await user.type(qualified, '60');
    await user.tab();
    await waitFor(() =>
      expect(savePipelineAlertMinutesAction).toHaveBeenCalledWith(
        'qualified_alert_minutes',
        null,
        expect.any(FormData),
      ),
    );
    const savedFormData = vi.mocked(savePipelineAlertMinutesAction).mock
      .calls[0]?.[2];
    expect(savedFormData?.get('minutes')).toBe('60');

    rerender(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings={false}
        canEditStages={false}
        qualifiedAlertMinutes={30}
        stages={[]}
        unansweredAlertMinutes={45}
      />,
    );
    expect(
      screen
        .getByLabelText('Parado em Qualificado após')
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen
        .getByLabelText('Sem resposta em Vendas após')
        .hasAttribute('disabled'),
    ).toBe(true);
  });
});
