import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  updateAutomationMessageAction,
  updateAutomationsEnabledAction,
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

  it('serializes M6 lead time as a validated timing object', async () => {
    const result = await updateAutomationMessageAction(
      messageForm({
        code: 'M6',
        enabled: 'false',
        template: 'Oi, {name}! {time}.',
        minutesBefore: '45',
      }),
    );

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith('update_automation_message', {
      p_code: 'M6',
      p_enabled: false,
      p_template: 'Oi, {name}! {time}.',
      p_timing: { minutes_before: 45 },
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
});
