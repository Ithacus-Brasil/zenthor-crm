// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import { PipelineSettings } from './pipeline-forms';
import { reorderPipelineStagesAction } from '@/app/(app)/ajustes/pipeline-actions';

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
  it('does not offer deactivation or deletion for an active system stage', async () => {
    const user = userEvent.setup();
    render(
      <PipelineSettings
        autoLostDays={7}
        canEditSettings
        canEditStages
        stages={[{ ...stages[0]!, system_kind: 'system' }]}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Ações para Novo lead' }),
    );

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
        stages={[{ ...stages[0]!, active: false, system_kind: 'system' }]}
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
        stages={stages}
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
        stages={stages}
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
        stages={stages}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Reordenar Novo lead' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Reordenar Novo lead' })
        .querySelector('svg')
        ?.getAttribute('width'),
    ).toBe('16');
  });
});
