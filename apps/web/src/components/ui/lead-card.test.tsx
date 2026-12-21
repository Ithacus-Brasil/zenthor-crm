// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { LeadCard } from './lead-card';

afterEach(() => {
  cleanup();
});

describe('LeadCard', () => {
  it('renders the demo badge before metadata without narrowing the name', () => {
    render(
      <LeadCard
        isDemo
        model="Z-Thor S"
        name="Quitéria Demo Nunes"
        source="Instagram"
      />,
    );

    const badge = screen.getByLabelText(ptBR.demoBadge.ariaLabel);
    const heading = screen.getByRole('heading', {
      name: 'Quitéria Demo Nunes',
    });

    expect(heading.contains(badge)).toBe(false);
    expect(badge.parentElement?.firstElementChild).toBe(badge);
    expect(badge.parentElement?.textContent).toContain('Z-Thor S');
    expect(badge.parentElement?.textContent).toContain('Instagram');
  });

  it('shows the demo badge by itself when no metadata is available', () => {
    render(<LeadCard isDemo name="Quitéria Demo Nunes" />);

    const badge = screen.getByLabelText(ptBR.demoBadge.ariaLabel);

    expect(badge.parentElement?.children).toHaveLength(1);
    expect(badge.parentElement?.firstElementChild).toBe(badge);
    expect(
      screen
        .getByRole('heading', { name: 'Quitéria Demo Nunes' })
        .contains(badge),
    ).toBe(false);
  });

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

  it('uses the Figma card typography and 12px card radius', () => {
    render(
      <LeadCard
        model="ZTX"
        name="Carlos Mendes"
        nextAction="Aguardando resposta"
        source="Instagram"
        stagnantDays={5}
      />,
    );

    const card = screen
      .getByRole('heading', { name: 'Carlos Mendes' })
      .closest('[data-slot="lead-card"]');
    expect(card?.className).toContain('rounded-card');
    expect(
      screen.getByRole('heading', { name: 'Carlos Mendes' }).className,
    ).toContain('font-semibold');
    expect(
      screen.getByText('Aguardando resposta').parentElement?.className,
    ).toContain('text-size-caption');
    expect(screen.getByText('5 dias parado').className).toContain(
      'text-alerta',
    );
  });

  it('renders a time alert instead of the days-stalled pill', () => {
    render(
      <LeadCard
        name="Carlos Mendes"
        stagnantDays={5}
        timeAlert="Parado há 45 min"
      />,
    );

    const alert = screen.getByText('Parado há 45 min');
    expect(alert.className).toContain('bg-destructive/8');
    expect(alert.className).toContain('text-destructive');
    expect(screen.queryByText('5 dias parado')).toBeNull();
  });

  it('keeps won cards free of time alerts', () => {
    render(
      <LeadCard
        currentStageId="won-stage"
        name="Carlos Mendes"
        stages={[
          {
            id: 'won-stage',
            name: 'Vendido',
            phase: 'sales',
            system_kind: 'won',
          },
        ]}
        stagnantDays={5}
        timeAlert="Parado há 45 min"
        wonDateLabel="Vendido hoje"
      />,
    );

    expect(screen.queryByText('Parado há 45 min')).toBeNull();
    expect(screen.queryByText('5 dias parado')).toBeNull();
  });

  it('overlays revealed actions without reserving their width and clamps next action', async () => {
    const user = userEvent.setup();
    const nextAction =
      'Cliente pediu para receber a proposta detalhada antes de confirmar a visita.';
    render(
      <LeadCard
        assigneeKind="user"
        assigneeName="Fernanda Seller"
        contactId="550e8400-e29b-41d4-a716-446655440000"
        conversationId="conversation-1"
        name="Ana Costa"
        nextAction={nextAction}
        onMoveStage={vi.fn()}
        unreadCount={2}
      />,
    );

    const avatar = screen.getByRole('img', { name: 'Fernanda Seller' });
    expect(avatar.className).toContain('right-lead-card-inset');
    expect(avatar.className).toContain('top-lead-card-inset');
    const header = screen
      .getByRole('heading', { name: 'Ana Costa' })
      .closest('header');
    expect(header?.className).toContain('pr-lead-card-avatar-clearance');

    const summary = screen.getByLabelText('Mover para');
    const details = summary.closest('details');
    const actions = summary.closest('div.absolute');
    expect(actions?.className).toContain('right-lead-card-menu-inset');
    expect(actions?.className).toContain('group-hover:opacity-100');
    expect(actions?.className).toContain('group-focus-within:opacity-100');
    expect(actions?.firstElementChild?.className).toContain('bg-branco');
    expect(actions?.firstElementChild?.className).toContain('before:w-2');
    expect(screen.getByText(nextAction).className).toContain('line-clamp-2');

    await user.click(summary);
    await user.tab();
    expect(details?.hasAttribute('open')).toBe(true);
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

  it('hides visit scheduling from a Won stage menu', async () => {
    const user = userEvent.setup();
    render(
      <LeadCard
        currentStageId="stage-won"
        name="Ana Costa"
        onMoveStage={vi.fn()}
        onScheduleVisit={vi.fn()}
        stages={[
          {
            id: 'stage-won',
            name: 'Ganho',
            phase: 'sales',
            system_kind: 'won',
          },
        ]}
      />,
    );

    await user.click(screen.getByLabelText('Mover para'));

    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });
});
