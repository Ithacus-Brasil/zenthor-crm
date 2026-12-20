import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveAiFaqsAction,
  saveAiRulesAction,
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

  it('validates each settings section before updating the database', async () => {
    await expect(
      updateAiSettingsAction('tone', {
        tone_formality: 'casual',
        emojis_enabled: false,
        max_message_chars: 1001,
        tone_notes: '',
      }),
    ).resolves.toEqual({ error: ptBR.aiSettings.common.validationError });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('updates only the selected settings and revalidates the IA layout', async () => {
    await expect(
      updateAiSettingsAction('instructions', {
        instructions: 'Fale com clareza.',
      }),
    ).resolves.toEqual({ ok: true });

    expect(mocks.from).toHaveBeenCalledWith('ai_settings');
    expect(mocks.update).toHaveBeenCalledWith({
      instructions: 'Fale com clareza.',
    });
    expect(mocks.eq).toHaveBeenCalledWith('id', 1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ia', 'layout');
  });

  it('validates and saves workshop and response-alert settings', async () => {
    const settings = {
      handoff_on_qualified: true,
      handoff_on_visit_scheduled: false,
      workshop_user_id: null,
      handoff_alert_minutes: 10,
      handoff_notes: 'Passar para a equipe.',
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

  it('saves the global switch immediately', async () => {
    await expect(setAiEnabledAction(false)).resolves.toEqual({ ok: true });

    expect(mocks.update).toHaveBeenCalledWith({ enabled: false });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ia', 'layout');
  });

  it('maps locked rule RPC errors to a pt-BR message', async () => {
    mocks.rpc.mockResolvedValue({ error: { code: '23514' } });
    const rule = {
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'never',
      text: 'Não oferecer crédito.',
      enabled: true,
    };

    await expect(saveAiRulesAction([rule])).resolves.toEqual({
      error: ptBR.aiSettings.common.systemRuleError,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('save_ai_rules', {
      p_rules: [rule],
    });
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
