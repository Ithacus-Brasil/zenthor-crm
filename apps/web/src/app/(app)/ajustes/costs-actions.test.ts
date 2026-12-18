import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  upsert: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  eq: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

import { ptBR } from '@/lib/i18n/pt-BR';
import {
  createFixedCostAction,
  deleteFixedCostAction,
  saveCostSettingsAction,
  updateFixedCostAction,
} from './costs-actions';

const costId = '00000000-0000-4000-8000-000000000501';

function costSettingsForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set('usd_brl_rate', '5,40');
  formData.set('ai_budget_usd', '30,00');
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

function fixedCostForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set('name', 'Supabase');
  formData.set('amount', '25,00');
  formData.set('currency', 'USD');
  for (const [key, value] of Object.entries(overrides)) {
    formData.set(key, value);
  }
  return formData;
}

describe('CRM cost settings actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000001',
      permissions: ['costs.manage'],
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.insert.mockResolvedValue({ error: null });
    mocks.eq.mockResolvedValue({ error: null });
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.delete.mockReturnValue({ eq: mocks.eq });
    mocks.createClient.mockResolvedValue({
      from: vi.fn(() => ({
        upsert: mocks.upsert,
        insert: mocks.insert,
        update: mocks.update,
        delete: mocks.delete,
      })),
    });
  });

  it('upserts the exchange rate and monthly budget', async () => {
    await expect(
      saveCostSettingsAction(null, costSettingsForm()),
    ).resolves.toEqual({ ok: true });

    expect(mocks.upsert).toHaveBeenCalledWith(
      {
        id: 1,
        usd_brl_rate: 5.4,
        ai_budget_usd: 30,
        updated_by: '00000000-0000-4000-8000-000000000001',
      },
      { onConflict: 'id' },
    );
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(1, '/ajustes/custos');
    expect(mocks.revalidatePath).toHaveBeenNthCalledWith(2, '/painel');
  });

  it('accepts four-decimal exchange rates with comma or dot separators', async () => {
    for (const rate of ['5,4321', '5.4321', 'R$ 5,4321']) {
      await expect(
        saveCostSettingsAction(null, costSettingsForm({ usd_brl_rate: rate })),
      ).resolves.toEqual({ ok: true });
      expect(mocks.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ usd_brl_rate: 5.4321 }),
        { onConflict: 'id' },
      );
    }
  });

  it('denies users without costs.manage before creating a client', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });

    await expect(
      saveCostSettingsAction(null, costSettingsForm()),
    ).resolves.toEqual({ error: ptBR.settings.costs.noPermission });
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('rejects rates and budgets outside their allowed ranges', async () => {
    await expect(
      saveCostSettingsAction(
        null,
        costSettingsForm({ usd_brl_rate: '100,01' }),
      ),
    ).resolves.toEqual({ error: ptBR.settings.costs.invalidRate });
    await expect(
      saveCostSettingsAction(
        null,
        costSettingsForm({ usd_brl_rate: '5,43219' }),
      ),
    ).resolves.toEqual({ error: ptBR.settings.costs.invalidRate });
    await expect(
      saveCostSettingsAction(
        null,
        costSettingsForm({ ai_budget_usd: '100.000,01' }),
      ),
    ).resolves.toEqual({ error: ptBR.settings.costs.invalidBudget });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it('inserts a fixed cost with a localized amount', async () => {
    await expect(createFixedCostAction(null, fixedCostForm())).resolves.toEqual(
      { ok: true },
    );

    expect(mocks.insert).toHaveBeenCalledWith({
      name: 'Supabase',
      amount: 25,
      currency: 'USD',
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ajustes/custos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('rejects invalid fixed-cost form data before inserting', async () => {
    await expect(
      createFixedCostAction(
        null,
        fixedCostForm({ name: ' ', amount: 'invalid' }),
      ),
    ).resolves.toEqual({ error: ptBR.settings.costs.invalidName });
    expect(mocks.insert).not.toHaveBeenCalled();

    await expect(
      createFixedCostAction(null, fixedCostForm({ amount: '25.00' })),
    ).resolves.toEqual({ error: ptBR.settings.costs.invalidAmount });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('updates a fixed cost by id', async () => {
    await expect(
      updateFixedCostAction(
        costId,
        null,
        fixedCostForm({ name: 'Hospedagem' }),
      ),
    ).resolves.toEqual({ ok: true });

    expect(mocks.update).toHaveBeenCalledWith({
      name: 'Hospedagem',
      amount: 25,
      currency: 'USD',
    });
    expect(mocks.eq).toHaveBeenCalledWith('id', costId);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ajustes/custos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('deletes a fixed cost by id', async () => {
    await expect(deleteFixedCostAction(costId)).resolves.toEqual({ ok: true });

    expect(mocks.delete).toHaveBeenCalledTimes(1);
    expect(mocks.eq).toHaveBeenCalledWith('id', costId);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ajustes/custos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/painel');
  });
});
