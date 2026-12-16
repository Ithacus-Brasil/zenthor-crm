// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisitDetails } from './visit-details';
import type { AgendaVisit } from '@/lib/agenda/page-data';
import { ptBR } from '@/lib/i18n/pt-BR';

const actions = vi.hoisted(() => ({
  cancel: vi.fn(),
  confirm: vi.fn(),
  attended: vi.fn(),
  noShow: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('@/app/(app)/agenda/actions', () => ({
  cancelVisitAction: actions.cancel,
  confirmVisitAction: actions.confirm,
  markVisitAttendedAction: actions.attended,
  markVisitNoShowAction: actions.noShow,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: actions.notifyError,
    success: actions.notifySuccess,
  },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'));
  actions.cancel.mockResolvedValue({ ok: true });
  actions.confirm.mockResolvedValue({ ok: true });
  actions.attended.mockResolvedValue({ ok: true });
  actions.noShow.mockResolvedValue({ ok: true });
});

const visit: AgendaVisit = {
  id: 'visit-1',
  contact_id: 'contact-1',
  seller_id: 'seller-1',
  product_id: 'product-1',
  starts_at: '2026-12-15T13:00:00.000Z',
  duration_min: 60,
  status: 'scheduled',
  confirmed_at: null,
  notes: 'Test ride',
  send_reminder_m6: false,
  cancel_reason: null,
  contact: {
    id: 'contact-1',
    name: 'Mariana Costa',
    phone: '+5511994621347',
    modelInterestId: 'product-1',
    assigneeUserId: 'seller-1',
    conversationId: 'conversation-1',
  },
  productModel: 'ZTX Pro',
  sellerName: 'Eduardo Ferreira',
  scheduledMessages: [],
};

function renderDetails(overrides: Partial<AgendaVisit> = {}) {
  const onOpenChange = vi.fn();
  const onReschedule = vi.fn();
  const onUpdated = vi.fn();
  render(
    <VisitDetails
      onOpenChange={onOpenChange}
      onReschedule={onReschedule}
      onUpdated={onUpdated}
      open
      visit={{ ...visit, ...overrides }}
    />,
  );
  return { onOpenChange, onReschedule, onUpdated };
}

describe('VisitDetails', () => {
  it('shows scheduled actions but hides outcomes before the visit date', () => {
    renderDetails();

    expect(screen.getByRole('button', { name: 'Confirmar' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Remarcar' })).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Cancelar visita' }),
    ).not.toBeNull();
    expect(screen.getByText('Lembrete 30 min antes: desligado')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Compareceu' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Não veio' })).toBeNull();
  });

  it('passes a reschedule request to the parent dialog', () => {
    const { onReschedule } = renderDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Remarcar' }));

    expect(onReschedule).toHaveBeenCalledOnce();
  });

  it('shows outcome actions on the scheduled local visit date', () => {
    renderDetails({ starts_at: '2026-12-14T13:00:00.000Z' });

    expect(screen.getByRole('button', { name: 'Compareceu' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Não veio' })).not.toBeNull();
  });

  it('hides scheduled actions for completed visits', () => {
    renderDetails({ status: 'attended' });

    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remarcar' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Cancelar visita' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compareceu' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Não veio' })).toBeNull();
    expect(screen.getByText('Compareceu')).not.toBeNull();
  });

  it('shows confirmation time instead of the Confirmar action', () => {
    renderDetails({ confirmed_at: '2026-12-14T13:20:00.000Z' });

    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
    expect(screen.getByText('Confirmada em 14/12 10:20')).not.toBeNull();
  });

  it('shows sent, skipped, and deferred automation states', () => {
    renderDetails({
      scheduledMessages: [
        {
          id: 'message-m5',
          code: 'M5',
          scheduled_for: '2026-12-15T13:00:00.000Z',
          status: 'sent',
          skip_reason: null,
        },
        {
          id: 'message-m6',
          code: 'M6',
          scheduled_for: '2026-12-15T13:30:00.000Z',
          status: 'skipped',
          skip_reason: 'lead_messaged_today',
        },
      ],
    });

    expect(
      screen.getByText(/Confirmação 10:00 — enviada às 10:00/),
    ).not.toBeNull();
    expect(
      screen.getByText(
        /Lembrete 10:30 — não enviada: o cliente já falou no dia/,
      ),
    ).not.toBeNull();
  });

  it('shows deferred automation messages in visit details', () => {
    renderDetails({
      scheduledMessages: [
        {
          id: 'message-m5',
          code: 'M5',
          scheduled_for: '2026-12-15T14:00:00.000Z',
          status: 'scheduled',
          skip_reason: 'deferred:min_gap',
        },
      ],
    });

    expect(
      screen.getByText(/adiada: intervalo mínimo entre mensagens/),
    ).not.toBeNull();
  });

  it('labels failed and stale automation messages', () => {
    renderDetails({
      scheduledMessages: [
        {
          id: 'message-failed',
          code: 'M5',
          scheduled_for: '2026-12-15T13:00:00.000Z',
          status: 'failed',
          skip_reason: 'send_failed',
        },
        {
          id: 'message-visit-changed',
          code: 'M6',
          scheduled_for: '2026-12-15T13:30:00.000Z',
          status: 'cancelled',
          skip_reason: 'visit_changed',
        },
      ],
    });

    expect(
      screen.getByText(/Confirmação 10:00 — falhou ao enviar/),
    ).not.toBeNull();
    expect(screen.getByText(/Lembrete 10:30 — não enviada/)).not.toBeNull();
  });

  it('labels empty automation messages as not sent', () => {
    renderDetails({
      scheduledMessages: [
        {
          id: 'message-empty',
          code: 'M5',
          scheduled_for: '2026-12-15T13:00:00.000Z',
          status: 'skipped',
          skip_reason: 'empty_message',
        },
      ],
    });

    expect(
      screen.getByText(/Confirmação 10:00 — não enviada: mensagem vazia/),
    ).not.toBeNull();
  });

  it('shows a toast after marking the visit as a no-show', async () => {
    const { onUpdated } = renderDetails({
      starts_at: '2026-12-14T13:00:00.000Z',
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Não veio' }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(actions.notifySuccess).toHaveBeenCalledWith(
      ptBR.contacts.activity.visitNoShow,
    );
    expect(actions.noShow).toHaveBeenCalledWith('visit-1');
    expect(onUpdated).toHaveBeenCalledOnce();
  });

  it('opens the optional-reason cancellation confirmation', () => {
    renderDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar visita' }));

    expect(
      screen.getByRole('heading', { name: 'Cancelar visita' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('textbox', { name: 'Motivo (opcional)' }),
    ).not.toBeNull();
  });

  it('shows cancellation errors in a toast', async () => {
    actions.cancel.mockResolvedValue({
      error: 'O motivo é inválido.',
      ok: false,
    });
    renderDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar visita' }));
    const cancelHeading = screen.getByRole('heading', {
      name: 'Cancelar visita',
    });
    const cancelDialog = cancelHeading.closest<HTMLElement>('[role="dialog"]');

    await act(async () => {
      fireEvent.click(
        within(cancelDialog!).getByRole('button', {
          name: 'Cancelar visita',
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(actions.notifyError).toHaveBeenCalledWith('O motivo é inválido.');
    expect(within(cancelDialog!).queryByRole('alert')).toBeNull();
  });

  it('limits the cancellation reason to 500 characters and shows a counter', () => {
    renderDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar visita' }));

    const reason = screen.getByRole('textbox', { name: 'Motivo (opcional)' });
    expect(reason).toHaveProperty('maxLength', 500);
    fireEvent.change(reason, { target: { value: 'a'.repeat(501) } });

    expect(reason).toHaveProperty('value', 'a'.repeat(500));
    expect(screen.getByText('500/500')).not.toBeNull();
  });

  it('closes the details after a successful confirmation', async () => {
    const { onOpenChange, onUpdated } = renderDetails();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(actions.confirm).toHaveBeenCalledWith('visit-1');
    expect(onUpdated).toHaveBeenCalledOnce();
  });
});
