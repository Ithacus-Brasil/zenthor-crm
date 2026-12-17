// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { InlineEditInput } from './inline-edit-input';

const { notifyError, notifySuccess } = vi.hoisted(() => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: notifyError, success: notifySuccess },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('InlineEditInput', () => {
  it('saves on blur only when the value changed and shows a success toast', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(
      <>
        <InlineEditInput
          label="Motivo"
          name="label"
          onSave={onSave}
          value="Preço"
        />
        <button type="button">Depois</button>
      </>,
    );
    const input = screen.getByRole('textbox', { name: 'Motivo' });

    await user.click(input);
    await user.tab();
    expect(onSave).not.toHaveBeenCalled();

    await user.type(input, ' atualizado');
    await user.tab();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledWith('Preço atualizado');
    expect(notifySuccess).toHaveBeenCalledWith('Alterações salvas.');
  });

  it('saves on Enter', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(
      <InlineEditInput
        label="Motivo"
        name="label"
        onSave={onSave}
        value="Preço"
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Motivo' });

    await user.type(input, ' atualizado{Enter}');
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith('Preço atualizado'),
    );
  });

  it('reverts to the last saved value on Escape without saving', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ ok: true });
    render(
      <>
        <InlineEditInput
          label="Motivo"
          name="label"
          onSave={onSave}
          value="Preço"
        />
        <button type="button">Depois</button>
      </>,
    );
    const input = screen.getByRole('textbox', { name: 'Motivo' });

    await user.type(input, ' alterado');
    await user.keyboard('{Escape}');
    expect((input as HTMLInputElement).value).toBe('Preço');
    await user.tab();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps the edited value and marks it invalid when saving fails', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ error: 'Falha ao salvar.' });
    render(
      <>
        <InlineEditInput
          label="Motivo"
          name="label"
          onSave={onSave}
          value="Preço"
        />
        <button type="button">Depois</button>
      </>,
    );
    const input = screen.getByRole('textbox', { name: 'Motivo' });

    await user.type(input, ' atualizado');
    await user.tab();

    await waitFor(() =>
      expect(
        screen
          .getByRole('textbox', { name: 'Motivo' })
          .getAttribute('aria-invalid'),
      ).toBe('true'),
    );
    expect(
      (screen.getByRole('textbox', { name: 'Motivo' }) as HTMLInputElement)
        .value,
    ).toBe('Preço atualizado');
    expect(screen.getByRole('alert').textContent).toBe('Falha ao salvar.');
    expect(
      screen
        .getByRole('textbox', { name: 'Motivo' })
        .getAttribute('aria-describedby'),
    ).toBeTruthy();
    expect(notifyError).toHaveBeenCalledWith('Falha ao salvar.');
  });
});
