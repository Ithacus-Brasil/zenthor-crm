// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiPaymentForm } from './ai-basic-forms';
import type { AiPaymentMethodRow, AiSettingsRow } from '@/lib/ai/data';

const mocks = vi.hoisted(() => ({
  createPaymentMethod: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  refresh: vi.fn(),
  updatePaymentMethodLabel: vi.fn(),
  updatePaymentMethodSettings: vi.fn(),
  updateAiSettings: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  createPaymentMethodAction: mocks.createPaymentMethod,
  updatePaymentMethodLabelAction: mocks.updatePaymentMethodLabel,
  updatePaymentMethodSettingsAction: mocks.updatePaymentMethodSettings,
  updateAiSettingsAction: mocks.updateAiSettings,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
}));

const settings = {
  id: 1,
  enabled: true,
  handoff_alert_minutes: 10,
  handoff_notes: '',
  handoff_on_qualified: true,
  handoff_on_visit_scheduled: true,
  max_installments: null,
  payment_condition: '',
  can_state_prices: false,
  updated_at: '2026-12-14T12:00:00.000Z',
  updated_by: null,
  visit_cities: ['Goiânia'],
  workshop_user_id: null,
} as AiSettingsRow;

const paymentMethod: AiPaymentMethodRow = {
  key: 'pix',
  label: 'Pix',
  enabled: true,
  requires_down_payment: false,
  allows_installments: false,
  position: 2,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.createPaymentMethod.mockResolvedValue({ ok: true });
  mocks.updatePaymentMethodLabel.mockResolvedValue({ ok: true });
  mocks.updatePaymentMethodSettings.mockResolvedValue({ ok: true });
  mocks.updateAiSettings.mockResolvedValue({ ok: true });
});

function renderForm(methods = [paymentMethod]) {
  render(
    <AiPaymentForm
      methods={methods}
      settings={settings}
      updatedLabel="Última alteração: Sistema, hoje às 08:00"
    />,
  );
}

describe('AiPaymentForm', () => {
  it('saves a renamed method when its label loses focus', async () => {
    renderForm();
    const input = screen.getByRole('textbox', {
      name: 'Nome da forma de pagamento: Pix',
    });

    fireEvent.change(input, { target: { value: 'Ação amanhã é fácil' } });
    await act(async () => {
      fireEvent.blur(input);
      await Promise.resolve();
    });

    expect(mocks.updatePaymentMethodLabel).toHaveBeenCalledWith({
      key: 'pix',
      label: 'Ação amanhã é fácil',
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('saves accented payment conditions', async () => {
    renderForm();
    const paymentCondition = 'Ação para amanhã é simples.';

    fireEvent.change(document.getElementById('ai-payment-condition')!, {
      target: { value: paymentCondition },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    expect(mocks.updateAiSettings).toHaveBeenCalledWith(
      'payment',
      expect.objectContaining({ payment_condition: paymentCondition }),
    );
  });

  it('saves the selected payment method flag', async () => {
    renderForm();

    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: 'Ativa: Pix' }));
      await Promise.resolve();
    });

    expect(mocks.updatePaymentMethodSettings).toHaveBeenCalledWith({
      key: 'pix',
      field: 'enabled',
      value: false,
    });
  });

  it('adds a payment method through the form action', async () => {
    renderForm();
    const input = screen.getByRole('textbox', {
      name: 'Adicionar forma de pagamento',
    });

    fireEvent.change(input, { target: { value: 'Cartão de débito' } });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Adicionar forma de pagamento' }),
      );
      await Promise.resolve();
    });

    expect(mocks.createPaymentMethod).toHaveBeenCalledWith({
      label: 'Cartão de débito',
    });
    expect((input as HTMLInputElement).value).toBe('');
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('shows a toast when saving a label fails', async () => {
    mocks.updatePaymentMethodLabel.mockResolvedValue({
      error: 'Não foi possível salvar.',
    });
    renderForm();
    const input = screen.getByRole('textbox', {
      name: 'Nome da forma de pagamento: Pix',
    });

    fireEvent.change(input, { target: { value: 'Transferência' } });
    await act(async () => {
      fireEvent.blur(input);
      await Promise.resolve();
    });

    expect(mocks.notifyError).toHaveBeenCalledWith('Não foi possível salvar.');
  });
});
