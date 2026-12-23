import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { removeDemoDataAction } from './demo-actions';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ rpc: mocks.rpc })),
}));

const counts = {
  total: 1,
  contacts: 1,
  conversations: 0,
  messages: 0,
  activities: 0,
  sales: 0,
  visits: 0,
  tasks: 0,
  scheduled_messages: 0,
  cadence_runs: 0,
  notifications: 0,
  ai_usage_events: 0,
  ai_turns: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    roleKey: 'custom_system',
    permissions: ['system.manage'],
  });
  mocks.rpc.mockResolvedValue({ data: counts, error: null });
});

describe('removeDemoDataAction', () => {
  it('requires system.manage rather than a built-in role', async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      roleKey: 'admin',
      permissions: [],
    });

    const result = await removeDemoDataAction('REMOVER');

    expect(result).toEqual({
      error: ptBR.settings.system.demoData.permissionError,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('requires the exact typed confirmation', async () => {
    const result = await removeDemoDataAction('remover');

    expect(result).toEqual({
      error: ptBR.settings.system.demoData.confirmationRequired,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('reports a database error without revalidating pages', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: new Error('demo_admin_only'),
    });

    const result = await removeDemoDataAction('REMOVER');

    expect(result).toEqual({
      error: ptBR.settings.system.demoData.removeError,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('removes demo data and revalidates each affected page', async () => {
    const result = await removeDemoDataAction('REMOVER');

    expect(result).toEqual({ counts });
    expect(mocks.rpc).toHaveBeenCalledWith('remove_demo_data');
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ['/ajustes/sistema'],
      ['/painel'],
      ['/pipeline'],
      ['/contatos'],
    ]);
  });
});
