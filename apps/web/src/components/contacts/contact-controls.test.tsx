// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactNoteForm, ContactStageForm } from './contact-controls';
import type { ContactFormStage } from './contact-form';

const { addContactNoteAction, updateContactStageAction } = vi.hoisted(() => ({
  addContactNoteAction: vi.fn(),
  updateContactStageAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  addContactNoteAction,
  addContactTagAction: vi.fn(),
  removeContactTagAction: vi.fn(),
  updateContactAssigneeAction: vi.fn(),
  updateContactStageAction,
}));

Element.prototype.scrollIntoView = vi.fn();

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ContactStageForm', () => {
  it('submits an unchanged lost stage while hiding the other terminal stage', async () => {
    const stages: ContactFormStage[] = [
      {
        id: 'stage-qualified',
        name: 'Qualificado',
        system_kind: 'qualified',
      },
      {
        id: 'stage-won',
        name: 'Ganho',
        system_kind: 'won',
      },
      {
        id: 'stage-lost',
        name: 'Perdido',
        system_kind: 'lost',
      },
    ];
    render(
      <ContactStageForm
        contactId="11111111-1111-4111-8111-111111111111"
        stageId="stage-lost"
        stages={stages}
      />,
    );
    const user = userEvent.setup();
    const trigger = screen.getByRole('combobox', { name: 'Etapa' });

    expect(trigger.textContent).toContain('Perdido');
    await user.click(trigger);

    expect(screen.getByRole('option', { name: 'Qualificado' })).not.toBeNull();
    expect(screen.queryByRole('option', { name: 'Ganho' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Perdido' })).not.toBeNull();

    await user.keyboard('{Escape}');
    updateContactStageAction.mockResolvedValue({ ok: true });
    await user.click(screen.getByRole('button', { name: 'Salvar etapa' }));

    await waitFor(() => {
      expect(updateContactStageAction).toHaveBeenCalledOnce();
    });
    expect(updateContactStageAction.mock.calls[0]?.[2].get('stage_id')).toBe(
      'stage-lost',
    );

    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'Qualificado' }));

    expect(trigger.textContent).toContain('Qualificado');
  });

  it('keeps the compact stage selector in sync after a refreshed contact', () => {
    const stages: ContactFormStage[] = [
      {
        id: 'stage-qualified',
        name: 'Qualificado',
        system_kind: 'qualified',
      },
      {
        id: 'stage-lost',
        name: 'Perdido',
        system_kind: 'lost',
      },
    ];
    const props = {
      compact: true,
      contactId: '11111111-1111-4111-8111-111111111111',
      stages,
    };
    const { rerender } = render(
      <ContactStageForm {...props} stageId="stage-lost" />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Etapa' });

    expect(trigger.textContent).toContain('Perdido');

    rerender(<ContactStageForm {...props} stageId="stage-qualified" />);

    expect(trigger.textContent).toContain('Qualificado');
  });
});

describe('ContactNoteForm', () => {
  it('preserves multiline notes and submits them with Ctrl+Enter', async () => {
    addContactNoteAction.mockResolvedValue({ ok: true });
    render(
      <ContactNoteForm
        compact
        contactId="11111111-1111-4111-8111-111111111111"
      />,
    );
    const user = userEvent.setup();
    const textarea = screen.getByRole('textbox', {
      name: 'Escreva uma nota para o histórico',
    }) as HTMLTextAreaElement;

    expect(textarea.rows).toBe(2);
    await user.type(textarea, 'Primeira linha{Enter}Segunda linha');

    expect(textarea.value).toBe('Primeira linha\nSegunda linha');

    await user.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => {
      expect(addContactNoteAction).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        null,
        expect.any(FormData),
      );
    });
    const submittedFormData = vi.mocked(addContactNoteAction).mock
      .calls[0]?.[2] as FormData | undefined;
    expect(submittedFormData?.get('text')).toBe(
      'Primeira linha\nSegunda linha',
    );
  });

  it('ignores repeated Ctrl+Enter keydown events', async () => {
    addContactNoteAction.mockResolvedValue({ ok: true });
    render(
      <ContactNoteForm
        compact
        contactId="11111111-1111-4111-8111-111111111111"
      />,
    );
    const user = userEvent.setup();
    const textarea = screen.getByRole('textbox', {
      name: 'Escreva uma nota para o histórico',
    });
    await user.type(textarea, 'Nota');

    fireEvent.keyDown(textarea, {
      key: 'Enter',
      ctrlKey: true,
      repeat: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(addContactNoteAction).not.toHaveBeenCalled();
  });

  it('ignores Ctrl+Enter while a note submission is pending', async () => {
    let resolveAction: (() => void) | undefined;
    addContactNoteAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAction = () => resolve({ ok: true });
        }),
    );
    render(
      <ContactNoteForm
        compact
        contactId="11111111-1111-4111-8111-111111111111"
      />,
    );
    const user = userEvent.setup();
    const textarea = screen.getByRole('textbox', {
      name: 'Escreva uma nota para o histórico',
    });
    await user.type(textarea, 'Nota');
    await user.keyboard('{Control>}{Enter}{/Control}');

    await waitFor(() => {
      expect(addContactNoteAction).toHaveBeenCalledOnce();
      expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
        true,
      );
    });
    fireEvent.keyDown(textarea, {
      key: 'Enter',
      ctrlKey: true,
      repeat: false,
    });

    expect(addContactNoteAction).toHaveBeenCalledOnce();
    await act(async () => {
      resolveAction?.();
    });
  });
});
