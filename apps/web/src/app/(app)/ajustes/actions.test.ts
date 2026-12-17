import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { saveStoreSettingsAction } from './actions';

const {
  createClient,
  from,
  getCurrentUser,
  hoursQuery,
  revalidatePath,
  storeQuery,
} = vi.hoisted(() => {
  const storeQuery = {
    eq: vi.fn(),
    update: vi.fn(),
  };
  const hoursQuery = {
    upsert: vi.fn(),
  };
  storeQuery.update.mockReturnValue(storeQuery);

  return {
    createClient: vi.fn(),
    from: vi.fn((table: string) =>
      table === 'store_settings' ? storeQuery : hoursQuery,
    ),
    getCurrentUser: vi.fn(),
    hoursQuery,
    revalidatePath: vi.fn(),
    storeQuery,
  };
});

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

function storeSettingsForm({
  emptyName = false,
  invalidHours = false,
}: {
  emptyName?: boolean;
  invalidHours?: boolean;
} = {}) {
  const formData = new FormData();
  formData.set('store_name', emptyName ? '' : 'Loja teste');
  formData.set('legal_name', '');
  formData.set('address', '');
  formData.set('map_link', '');
  formData.set('phone', '');

  for (let weekday = 0; weekday < 7; weekday += 1) {
    const closed = weekday === 0;
    formData.set(`weekday_${weekday}`, String(weekday));
    formData.set(`closed_${weekday}`, closed ? 'on' : '');
    formData.set(
      `opens_at_${weekday}`,
      closed ? '' : invalidHours && weekday === 1 ? '10:00' : '09:00',
    );
    formData.set(
      `closes_at_${weekday}`,
      closed ? '' : invalidHours && weekday === 1 ? '09:00' : '18:00',
    );
  }

  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    id: '11111111-1111-4111-8111-111111111111',
    permissions: ['settings.edit'],
  });
  createClient.mockResolvedValue({ from });
  storeQuery.eq.mockResolvedValue({ error: null });
  hoursQuery.upsert.mockResolvedValue({ error: null });
});

describe('saveStoreSettingsAction', () => {
  it('returns both store and rendered opening-hour field errors before writing', async () => {
    const result = await saveStoreSettingsAction(
      null,
      storeSettingsForm({ emptyName: true, invalidHours: true }),
    );

    expect(result?.fieldErrors).toMatchObject({
      store_name: expect.any(Array),
      closes_at_1: expect.any(Array),
    });
    expect(result?.error).toBeTruthy();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('updates store info and upserts all seven hours with the closed marker', async () => {
    const result = await saveStoreSettingsAction(null, storeSettingsForm());

    expect(result).toEqual({ ok: true });
    expect(storeQuery.update).toHaveBeenCalledWith({
      store_name: 'Loja teste',
      legal_name: null,
      address: null,
      map_link: null,
      phone: null,
      updated_by: '11111111-1111-4111-8111-111111111111',
    });
    const hours = hoursQuery.upsert.mock.calls[0]?.[0];
    expect(hours).toHaveLength(7);
    expect(hours[0]).toMatchObject({
      weekday: 0,
      closed: true,
      opens_at: null,
      closes_at: null,
    });
    expect(hours[1]).toMatchObject({
      weekday: 1,
      closed: false,
      opens_at: '09:00',
      closes_at: '18:00',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/ajustes/loja');
  });

  it('keeps the settings edit permission check', async () => {
    getCurrentUser.mockResolvedValue({ id: 'user', permissions: [] });

    const result = await saveStoreSettingsAction(null, storeSettingsForm());

    expect(result?.error).toBe(ptBR.settings.store.noEditPermission);
    expect(createClient).not.toHaveBeenCalled();
  });

  it('returns the existing save error when the store update fails', async () => {
    storeQuery.eq.mockResolvedValue({ error: { message: 'failure' } });

    const result = await saveStoreSettingsAction(null, storeSettingsForm());

    expect(result?.error).toBe(ptBR.settings.store.saveError);
    expect(hoursQuery.upsert).not.toHaveBeenCalled();
  });
});
