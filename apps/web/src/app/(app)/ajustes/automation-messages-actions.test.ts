import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  setAutomationMessageImagesAction,
  updateAutomationMessageAction,
  updateAutomationsEnabledAction,
  updateFollowUpSettingsAction,
} from './automation-messages-actions';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

function messageForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set('code', 'M5');
  formData.set('enabled', 'true');
  formData.set('template', 'Bom dia, {name}! {time}.');
  formData.set('at', '09:00');
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  if (formData.get('code') === 'M9' && !formData.has('aiWritten')) {
    formData.set('aiWritten', 'false');
  }
  return formData;
}

describe('automation message settings actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['templates.edit', 'settings.edit'],
    });
    mocks.rpc.mockResolvedValue({ error: null });
    mocks.eq.mockResolvedValue({ error: null });
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.createClient.mockResolvedValue({
      rpc: mocks.rpc,
      from: () => ({ update: mocks.update }),
    });
  });

  it('validates unknown variables before calling the RPC', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({ template: 'Olá, {nome}!' }),
    );

    expect(result).toEqual({
      error: 'Variável desconhecida: nome',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(['   ', ' {name} {model} '])(
    'rejects templates without literal message text: %s',
    async (template) => {
      const result = await updateAutomationMessageAction(
        messageForm({ template }),
      );

      expect(result?.error).toBe(ptBR.settings.automations.templateRequired);
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it('rejects off-step M5 timing before calling the RPC', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({ at: '06:15' }),
    );

    expect(result?.error).toBe(
      'Escolha um horário entre 06:00 e 12:00, de 30 em 30 minutos.',
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects invalid enabled values before calling the RPC', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({ enabled: 'yes' }),
    );

    expect(result?.error).toBe(ptBR.settings.automations.saveError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires templates.edit and maps the validated values to the RPC', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });
    const denied = await updateAutomationMessageAction(messageForm());
    expect(denied?.error).toBe(
      'Você não tem permissão para alterar as mensagens automáticas.',
    );
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['templates.edit'],
    });
    const result = await updateAutomationMessageAction(messageForm());

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith('update_automation_message', {
      p_code: 'M5',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: { at: '09:00' },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      '/ajustes/mensagens-automaticas',
    );
  });

  it('saves accented automatic-message templates through the RPC', async () => {
    const template = 'Bom dia, {name}! Sua ação para amanhã é às {time}.';

    await expect(
      updateAutomationMessageAction(messageForm({ template })),
    ).resolves.toEqual({ ok: true });

    expect(mocks.rpc).toHaveBeenCalledWith('update_automation_message', {
      p_code: 'M5',
      p_enabled: true,
      p_template: template,
      p_timing: { at: '09:00' },
    });
  });

  it('rejects updates for the removed M6 code', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({
        code: 'M6',
        enabled: 'false',
        template: 'Oi, {name}! {time}.',
        minutesBefore: '45',
      }),
    );

    expect(result?.error).toBe(ptBR.settings.automations.saveError);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('validates M7 time and serializes M8 and M9 timing', async () => {
    const invalidM7 = await updateAutomationMessageAction(
      messageForm({ code: 'M7', at: '07:30' }),
    );
    expect(invalidM7?.error).toBe(ptBR.settings.automations.invalidM7Time);
    expect(mocks.rpc).not.toHaveBeenCalled();

    const m7 = await updateAutomationMessageAction(
      messageForm({ code: 'M7', at: '18:00' }),
    );
    expect(m7).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenLastCalledWith('update_automation_message', {
      p_code: 'M7',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: { days_after: 1, at: '18:00' },
    });

    const m8 = await updateAutomationMessageAction(messageForm({ code: 'M8' }));
    expect(m8).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenLastCalledWith('update_automation_message', {
      p_code: 'M8',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: {},
    });

    const m9 = await updateAutomationMessageAction(
      messageForm({
        code: 'M9',
        day1: '1',
        day2: '3',
        day3: '7',
      }),
    );
    expect(m9).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenLastCalledWith('set_automation_ai_written', {
      p_code: 'M9',
      p_enabled: false,
    });

    const invalidM10 = await updateAutomationMessageAction(
      messageForm({ code: 'M10', at: '07:30' }),
    );
    expect(invalidM10?.error).toBe(ptBR.settings.automations.invalidM7Time);

    const m10 = await updateAutomationMessageAction(
      messageForm({ code: 'M10', at: '10:30' }),
    );
    expect(m10).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenLastCalledWith('update_automation_message', {
      p_code: 'M10',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: { at: '10:30' },
    });

    const m11 = await updateAutomationMessageAction(
      messageForm({ code: 'M11' }),
    );
    expect(m11).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenLastCalledWith('update_automation_message', {
      p_code: 'M11',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: {},
    });
  });

  it('saves the M9 AI-writing flag after the message update succeeds', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({
        code: 'M9',
        day1: '1',
        day2: '3',
        day3: '7',
        aiWritten: 'true',
      }),
    );

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'update_automation_message', {
      p_code: 'M9',
      p_enabled: true,
      p_template: 'Bom dia, {name}! {time}.',
      p_timing: { days: [1, 3, 7] },
    });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'set_automation_ai_written', {
      p_code: 'M9',
      p_enabled: true,
    });
  });

  it('rejects unordered M9 days and validates follow-up settings from 1 to 60', async () => {
    const invalidDays = await updateAutomationMessageAction(
      messageForm({
        code: 'M9',
        day1: '3',
        day2: '3',
        day3: '7',
      }),
    );
    expect(invalidDays?.error).toBe(
      ptBR.settings.automations.invalidCadenceDays,
    );
    expect(mocks.rpc).not.toHaveBeenCalled();

    const invalidSettings = new FormData();
    invalidSettings.set('autoLostDays', '61');
    expect(await updateFollowUpSettingsAction(invalidSettings)).toEqual({
      error: ptBR.settings.automations.invalidAutoLostDays,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();

    invalidSettings.set('autoLostDays', '14');
    expect(await updateFollowUpSettingsAction(invalidSettings)).toEqual({
      ok: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith('update_follow_up_settings', {
      p_auto_lost_days: 14,
    });
  });

  it('requires settings.edit for the global automation switch', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: ['templates.edit'],
    });
    const formData = new FormData();
    formData.set('enabled', 'false');

    const denied = await updateAutomationsEnabledAction(formData);
    expect(denied?.error).toBe(
      'Você não tem permissão para alterar o envio automático.',
    );
    expect(mocks.update).not.toHaveBeenCalled();

    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['settings.edit'],
    });
    const result = await updateAutomationsEnabledAction(formData);
    expect(result).toEqual({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith({
      automations_enabled: false,
      updated_by: 'manager-1',
    });
  });

  it('validates image codes, image rows, UUIDs, and the five-image limit', async () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    const tooMany = Array.from({ length: 6 }, () => ({
      kind: 'product_media',
      id,
    }));

    expect(await setAutomationMessageImagesAction('M6', [])).toEqual({
      error: ptBR.settings.automations.images.invalid,
    });
    expect(
      await setAutomationMessageImagesAction('M5', [{ kind: 'other', id }]),
    ).toEqual({ error: ptBR.settings.automations.images.invalid });
    expect(
      await setAutomationMessageImagesAction('M5', [
        { kind: 'product_media', id: 'not-a-uuid' },
      ]),
    ).toEqual({ error: ptBR.settings.automations.images.invalid });
    expect(await setAutomationMessageImagesAction('M5', tooMany)).toEqual({
      error: ptBR.settings.automations.images.invalid,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('maps image kinds to the RPC and revalidates settings', async () => {
    const productMediaId = '550e8400-e29b-41d4-a716-446655440000';
    const savedFileId = '8b9f2a94-0ac5-4b5d-8b8e-97189c75df07';

    const result = await setAutomationMessageImagesAction('M7', [
      { kind: 'product_media', id: productMediaId },
      { kind: 'saved_file', id: savedFileId },
    ]);

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith('set_automation_message_media', {
      p_code: 'M7',
      p_items: [
        { source_media_id: productMediaId },
        { saved_file_id: savedFileId },
      ],
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      '/ajustes/mensagens-automaticas',
    );
  });

  it('requires templates.edit and maps validation and permission errors', async () => {
    const items = [
      {
        kind: 'product_media',
        id: '550e8400-e29b-41d4-a716-446655440000',
      },
    ];
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });
    expect(await setAutomationMessageImagesAction('M5', items)).toEqual({
      error: ptBR.settings.automations.noTemplatePermission,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['templates.edit'],
    });
    mocks.rpc.mockResolvedValueOnce({ error: { code: '22023' } });
    expect(await setAutomationMessageImagesAction('M5', items)).toEqual({
      error: ptBR.settings.automations.images.invalid,
    });
    mocks.rpc.mockResolvedValueOnce({ error: { code: '42501' } });
    expect(await setAutomationMessageImagesAction('M5', items)).toEqual({
      error: ptBR.settings.automations.noTemplatePermission,
    });
  });
});
