import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPaymentMethodAction,
  updatePaymentMethodLabelAction,
  updatePaymentMethodSettingsAction,
} from './actions';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => {
  const query = {
    eq: vi.fn(),
    insert: vi.fn(),
    maybeSingle: vi.fn(),
    order: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
  };

  return {
    createClient: vi.fn(),
    getCurrentUser: vi.fn(),
    query,
    revalidatePath: vi.fn(),
  };
});

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

describe('payment method actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'admin-1',
      roleKey: 'admin',
      permissions: ['ai.configure'],
    });
    mocks.query.eq.mockReturnValue(mocks.query);
    mocks.query.update.mockReturnValue(mocks.query);
    mocks.query.select.mockReturnValue(mocks.query);
    mocks.query.maybeSingle.mockResolvedValue({
      data: { key: 'pix' },
      error: null,
    });
    mocks.query.order.mockResolvedValue({
      data: [
        { key: 'cartao_de_debito', position: 4 },
        { key: 'pix', position: 2 },
      ],
      error: null,
    });
    mocks.query.insert.mockResolvedValue({ error: null });
    mocks.createClient.mockResolvedValue({
      from: vi.fn(() => mocks.query),
    });
  });

  it('requires ai.configure to create methods', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      roleKey: 'seller',
      permissions: [],
    });

    await expect(
      createPaymentMethodAction({ label: 'Cartão de débito' }),
    ).resolves.toEqual({
      error: ptBR.aiSettings.common.permissionError,
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('creates a slugged enabled method at the next position', async () => {
    await expect(
      createPaymentMethodAction({ label: 'Cartão de débito' }),
    ).resolves.toEqual({ ok: true });

    expect(mocks.query.insert).toHaveBeenCalledWith({
      key: 'cartao_de_debito_2',
      label: 'Cartão de débito',
      enabled: true,
      position: 5,
    });
  });

  it('updates editable labels and flags without changing the key', async () => {
    await expect(
      updatePaymentMethodLabelAction({
        key: 'pix',
        label: 'Ação para amanhã é simples.',
      }),
    ).resolves.toEqual({ ok: true });
    expect(mocks.query.update).toHaveBeenCalledWith({
      label: 'Ação para amanhã é simples.',
    });
    expect(mocks.query.eq).toHaveBeenCalledWith('key', 'pix');

    mocks.query.update.mockClear();
    await expect(
      updatePaymentMethodSettingsAction({
        key: 'pix',
        field: 'requires_down_payment',
        value: true,
      }),
    ).resolves.toEqual({ ok: true });
    expect(mocks.query.update).toHaveBeenCalledWith({
      requires_down_payment: true,
    });
  });
});
