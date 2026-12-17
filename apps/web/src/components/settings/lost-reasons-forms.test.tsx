// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import {
  deleteLostReasonAction,
  setLostReasonActiveAction,
  updateLostReasonAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { LostReasonsForm } from './lost-reasons-forms';

const { refresh } = vi.hoisted(() => ({
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/app/(app)/ajustes/pipeline-actions', () => ({
  addLostReasonAction: vi.fn(),
  deleteLostReasonAction: vi.fn(),
  setLostReasonActiveAction: vi.fn(),
  updateLostReasonAction: vi.fn(),
}));

const reason = {
  id: '11111111-1111-4111-8111-111111111111',
  label: 'Preço',
  system_kind: null,
  recovery_delay_days: 30,
  active: true,
  position: 1,
};

beforeEach(() => {
  vi.mocked(updateLostReasonAction).mockResolvedValue({ ok: true });
  vi.mocked(setLostReasonActiveAction).mockResolvedValue({ ok: true });
  vi.mocked(deleteLostReasonAction).mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('LostReasonsForm', () => {
  it('uses the no-recovery placeholder and sends an empty delay when cleared', async () => {
    const user = userEvent.setup();
    render(<LostReasonsForm reasons={[reason]} />);
    const input = screen.getByRole('spinbutton', {
      name: 'Recuperar após (dias)',
    });

    expect(input.getAttribute('placeholder')).toBe('Sem retomada');
    await user.clear(input);
    await user.tab();

    await waitFor(() => expect(updateLostReasonAction).toHaveBeenCalledOnce());
    const formData = vi.mocked(updateLostReasonAction).mock.calls[0]?.[2];
    expect(formData?.get('recovery_delay_days')).toBe('');
  });

  it('queues edits using the most recently saved values', async () => {
    let resolveFirst!: (value: { ok: true }) => void;
    vi.mocked(updateLostReasonAction).mockImplementationOnce(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const user = userEvent.setup();
    render(<LostReasonsForm reasons={[reason]} />);
    const nameInput = screen.getByRole('textbox', { name: 'Motivo' });
    const delayInput = screen.getByRole('spinbutton', {
      name: 'Recuperar após (dias)',
    });

    await user.clear(nameInput);
    await user.type(nameInput, 'Preço atualizado');
    await user.tab();
    await waitFor(() => expect(updateLostReasonAction).toHaveBeenCalledOnce());

    await user.clear(delayInput);
    await user.type(delayInput, '45');
    await user.tab();
    expect(updateLostReasonAction).toHaveBeenCalledOnce();

    const firstFormData = vi.mocked(updateLostReasonAction).mock.calls[0]?.[2];
    expect(firstFormData?.get('label')).toBe('Preço atualizado');
    expect(firstFormData?.get('recovery_delay_days')).toBe('30');

    resolveFirst({ ok: true });
    await waitFor(() =>
      expect(updateLostReasonAction).toHaveBeenCalledTimes(2),
    );
    const secondFormData = vi.mocked(updateLostReasonAction).mock.calls[1]?.[2];
    expect(secondFormData?.get('label')).toBe('Preço atualizado');
    expect(secondFormData?.get('recovery_delay_days')).toBe('45');
  });

  it('does not offer Excluir for a system reason', async () => {
    const user = userEvent.setup();
    render(
      <LostReasonsForm reasons={[{ ...reason, system_kind: 'system' }]} />,
    );

    await user.click(screen.getByRole('button', { name: 'Ações para Preço' }));

    expect(screen.queryByRole('menuitem', { name: 'Desativar' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
  });

  it('lets an inactive system reason be activated', async () => {
    const user = userEvent.setup();
    render(
      <LostReasonsForm
        reasons={[{ ...reason, active: false, system_kind: 'system' }]}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Ações para Preço' }));

    expect(screen.getByRole('menuitem', { name: 'Ativar' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Desativar' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
  });
});
