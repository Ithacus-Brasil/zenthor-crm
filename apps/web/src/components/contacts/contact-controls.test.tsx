// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactStageForm } from './contact-controls';
import type { ContactFormStage } from './contact-form';

const { updateContactStageAction } = vi.hoisted(() => ({
  updateContactStageAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  addContactNoteAction: vi.fn(),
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
