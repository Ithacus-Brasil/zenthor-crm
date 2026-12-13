// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadCard } from './lead-card';

afterEach(() => {
  cleanup();
});

describe('LeadCard', () => {
  it('renders the AI avatar, unread count, next action, and stalled chip', () => {
    render(
      <LeadCard
        assigneeKind="ai"
        contactId="550e8400-e29b-41d4-a716-446655440000"
        name="Ana Costa"
        nextAction="Responder cliente · há 5 min"
        stagnantDays={3}
        unreadCount={2}
      />,
    );

    expect(screen.getByRole('img', { name: 'IA' })).not.toBeNull();
    expect(screen.getByText('2')).not.toBeNull();
    expect(screen.getByText('Responder cliente · há 5 min')).not.toBeNull();
    expect(screen.getByText('3 dias parado')).not.toBeNull();
  });

  it('opens the stage menu and invokes stage and terminal actions', async () => {
    const user = userEvent.setup();
    const onMoveStage = vi.fn();
    const onMarkWon = vi.fn();
    const onMarkLost = vi.fn();
    render(
      <LeadCard
        currentStageId="stage-new"
        name="Ana Costa"
        onMarkLost={onMarkLost}
        onMarkWon={onMarkWon}
        onMoveStage={onMoveStage}
        stages={[
          {
            id: 'stage-new',
            name: 'Novo lead',
            phase: 'presales',
            system_kind: 'new_lead',
          },
          {
            id: 'stage-qualified',
            name: 'Qualificado',
            phase: 'sales',
            system_kind: 'qualified',
          },
        ]}
      />,
    );

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(screen.getByRole('button', { name: 'Qualificado' }));
    expect(onMoveStage).toHaveBeenCalledWith('stage-qualified');

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(screen.getByRole('button', { name: 'Marcar como ganho' }));
    expect(onMarkWon).toHaveBeenCalledOnce();

    await user.click(screen.getByLabelText('Mover para'));
    await user.click(
      screen.getByRole('button', { name: 'Marcar como perdido' }),
    );
    await waitFor(() => expect(onMarkLost).toHaveBeenCalledOnce());
  });
});
