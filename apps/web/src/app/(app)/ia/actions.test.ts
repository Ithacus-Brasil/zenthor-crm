import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveAiFaqsAction,
  saveProductSellerNotesAction,
  setAiEnabledAction,
  setRoundRobinPoolAction,
  updateAiSettingsAction,
} from './actions';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => {
  const query = {
    eq: vi.fn(),
    update: vi.fn(),
  };

  return {
    createClient: vi.fn(),
    eq: query.eq,
    from: vi.fn(),
    getCurrentUser: vi.fn(),
    query,
    revalidatePath: vi.fn(),
    rpc: vi.fn(),
    update: query.update,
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

describe('AI settings actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'admin-1',
      roleKey: 'admin',
      permissions: ['ai.configure'],
    });
    mocks.query.update.mockReturnValue(mocks.query);
    mocks.query.eq.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue(mocks.query);
    mocks.rpc.mockResolvedValue({ error: null });
    mocks.createClient.mockResolvedValue({
      from: mocks.from,
      rpc: mocks.rpc,
    });
  });

  it('requires ai.configure for general settings changes', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });

    await expect(setAiEnabledAction(true)).resolves.toEqual({
      error: ptBR.aiSettings.common.permissionError,
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('validates and saves workshop and response-alert settings', async () => {
    const settings = {
      handoff_on_qualified: true,
      handoff_on_visit_scheduled: false,
      workshop_user_id: null,
      handoff_alert_minutes: 10,
      handoff_notes: 'Ação para amanhã é simples.',
    };

    await expect(updateAiSettingsAction('handoff', settings)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.update).toHaveBeenCalledWith(settings);
  });

  it('rejects handoff alert minutes outside the allowed range', async () => {
    await expect(
      updateAiSettingsAction('handoff', {
        handoff_on_qualified: true,
        handoff_on_visit_scheduled: true,
        workshop_user_id: null,
        handoff_alert_minutes: 241,
        handoff_notes: '',
      }),
    ).resolves.toEqual({ error: ptBR.aiSettings.common.validationError });

    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('saves accented payment settings', async () => {
    const settings = {
      payment_condition: 'Ação para amanhã é simples.',
      max_installments: null,
      can_state_prices: false,
    };

    await expect(updateAiSettingsAction('payment', settings)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.update).toHaveBeenCalledWith(settings);
  });

  it('saves the global switch immediately', async () => {
    await expect(setAiEnabledAction(false)).resolves.toEqual({ ok: true });

    expect(mocks.update).toHaveBeenCalledWith({ enabled: false });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ia', 'layout');
  });

  it('rejects FAQs that are enabled without an answer', async () => {
    await expect(
      saveAiFaqsAction([
        {
          id: null,
          question: 'Qual é a garantia?',
          answer: '  ',
          enabled: true,
        },
      ]),
    ).resolves.toEqual({ error: ptBR.aiSettings.pages.faqs.emptyAnswer });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('saves accented FAQ text through the RPC', async () => {
    const faqs = [
      {
        id: null,
        question: 'Ação para amanhã é fácil?',
        answer: 'Ação amanhã é simples.',
        enabled: true,
      },
    ];

    await expect(saveAiFaqsAction(faqs)).resolves.toEqual({ ok: true });

    expect(mocks.rpc).toHaveBeenCalledWith('save_ai_faqs', {
      p_faqs: faqs,
    });
  });

  it.each(['seller', 'manager', 'custom_profile'])(
    'allows active %s users to save product seller notes without ai.configure',
    async (roleKey) => {
      mocks.getCurrentUser.mockResolvedValue({
        id: `${roleKey}-1`,
        roleKey,
        permissions: [],
      });

      const notes = [
        {
          product_id: '11111111-1111-4111-8111-111111111111',
          notes: 'Autonomia ampliada',
        },
      ];

      await expect(saveProductSellerNotesAction(notes)).resolves.toEqual({
        ok: true,
      });
      expect(mocks.rpc).toHaveBeenCalledWith('save_product_seller_notes', {
        p_notes: notes,
      });
    },
  );

  it('rejects product seller notes longer than 1500 characters', async () => {
    await expect(
      saveProductSellerNotesAction([
        {
          product_id: '11111111-1111-4111-8111-111111111111',
          notes: 'x'.repeat(1501),
        },
      ]),
    ).resolves.toEqual({ error: ptBR.aiSettings.common.validationError });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('saves all product seller notes through the RPC', async () => {
    const notes = [
      {
        product_id: '11111111-1111-4111-8111-111111111111',
        notes: 'Ação para amanhã é simples.',
      },
      {
        product_id: '22222222-2222-4222-8222-222222222222',
        notes: '',
      },
    ];

    await expect(saveProductSellerNotesAction(notes)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.rpc).toHaveBeenCalledWith('save_product_seller_notes', {
      p_notes: notes,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ia', 'layout');
  });

  it('allows users.manage to configure a non-empty round-robin pool', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['users.manage'],
    });
    const userId = '22222222-2222-4222-8222-222222222222';

    await expect(setRoundRobinPoolAction([userId])).resolves.toEqual({
      ok: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('set_round_robin_pool', {
      p_user_ids: [userId],
    });
  });

  it('rejects an empty round-robin pool before the RPC', async () => {
    await expect(setRoundRobinPoolAction([])).resolves.toEqual({
      error: ptBR.aiSettings.pages.handoff.emptyPool,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
