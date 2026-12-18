import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

import { ptBR } from '@/lib/i18n/pt-BR';
import { saveMonthlyTargetAction } from './target-actions';

function targetForm({
  month = '2026-12-01',
  revenueTarget = '',
  salesTarget = '15',
} = {}) {
  const formData = new FormData();
  formData.set('month', month);
  formData.set('salesTarget', salesTarget);
  formData.set('revenueTarget', revenueTarget);
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({
    id: '00000000-0000-4000-8000-000000000001',
    permissions: ['targets.edit'],
  });
  mocks.upsert.mockResolvedValue({ error: null });
  mocks.createClient.mockResolvedValue({
    from: vi.fn(() => ({ upsert: mocks.upsert })),
  });
});

describe('saveMonthlyTargetAction', () => {
  it('upserts the selected month and revalidates the dashboard', async () => {
    await expect(
      saveMonthlyTargetAction(
        targetForm({ revenueTarget: '150.000,50', salesTarget: '15' }),
      ),
    ).resolves.toEqual({ ok: true });

    expect(mocks.upsert).toHaveBeenCalledWith(
      {
        month: '2026-12-01',
        sales_target: 15,
        revenue_target: 150000.5,
        updated_by: '00000000-0000-4000-8000-000000000001',
      },
      { onConflict: 'month' },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('returns the generic error without target-edit permission', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000001',
      permissions: [],
    });

    await expect(saveMonthlyTargetAction(targetForm())).resolves.toEqual({
      error: ptBR.dashboard.targetDialog.saveError,
    });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('rejects sales targets that are not non-negative integers', async () => {
    await expect(
      saveMonthlyTargetAction(targetForm({ salesTarget: '-1' })),
    ).resolves.toEqual({
      error: ptBR.dashboard.targetDialog.invalidSales,
    });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('rejects invalid revenue targets', async () => {
    await expect(
      saveMonthlyTargetAction(targetForm({ revenueTarget: '15,999' })),
    ).resolves.toEqual({
      error: ptBR.dashboard.targetDialog.invalidRevenue,
    });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('returns a generic error when row-level security rejects an upsert', async () => {
    mocks.upsert.mockResolvedValue({ error: { code: '42501' } });

    await expect(saveMonthlyTargetAction(targetForm())).resolves.toEqual({
      error: ptBR.dashboard.targetDialog.saveError,
    });
  });
});
