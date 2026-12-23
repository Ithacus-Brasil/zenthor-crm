import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProductAction, updateProductAction } from './actions';
import { PRODUCT_SPEC_FIELDS_MARKER } from '@/lib/inventory/schemas';

const { createClient, from, getCurrentUser, query, redirect, revalidatePath } =
  vi.hoisted(() => {
    const query = {
      eq: vi.fn(),
      insert: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn(),
      order: vi.fn(),
      select: vi.fn(),
      single: vi.fn(),
      update: vi.fn(),
    };
    query.eq.mockReturnValue(query);
    query.insert.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.select.mockReturnValue(query);
    query.update.mockReturnValue(query);

    return {
      createClient: vi.fn(),
      from: vi.fn(() => query),
      getCurrentUser: vi.fn(),
      query,
      redirect: vi.fn(),
      revalidatePath: vi.fn(),
    };
  });

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    permissions: ['inventory.edit', 'prices.edit'],
  });
  createClient.mockResolvedValue({ from });
  query.maybeSingle.mockResolvedValue({
    data: { position: 4 },
    error: null,
  });
  query.single.mockResolvedValue({
    data: { id: '33333333-3333-4333-8333-333333333333' },
    error: null,
  });
});

describe('createProductAction', () => {
  it('redirects to the created product with a flash notice', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set('active', 'true');
    formData.set('price', '1000');
    formData.set('charge_cost_brl', '2.50');

    await createProductAction(null, formData);

    expect(query.insert).toHaveBeenCalledWith(
      expect.objectContaining({ charge_cost_brl: 2.5 }),
    );
    expect(redirect).toHaveBeenCalledWith(
      '/estoque/33333333-3333-4333-8333-333333333333?aviso=criado',
    );
    expect(revalidatePath).toHaveBeenCalledWith('/estoque');
    expect(revalidatePath).toHaveBeenCalledWith(
      '/estoque/33333333-3333-4333-8333-333333333333',
    );
  });

  it('requires a price when the user can edit prices', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set('active', 'on');

    const result = await createProductAction(null, formData);

    expect(result).toEqual({
      error: 'Informe o preço.',
      fieldErrors: { price: ['Informe o preço.'] },
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('includes the price error alongside empty brand and model errors', async () => {
    const result = await createProductAction(null, new FormData());

    expect(result?.fieldErrors).toMatchObject({
      brand: ['Informe a marca.'],
      model: ['Informe o modelo.'],
      price: ['Informe o preço.'],
    });
  });

  it('does not require or insert a price without price permission', async () => {
    getCurrentUser.mockResolvedValue({
      permissions: ['inventory.edit'],
    });
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set('active', '');

    const result = await createProductAction(null, formData);
    const insertedProduct = query.insert.mock.calls[0]?.[0];

    expect(result?.error).toBeUndefined();
    expect(result?.fieldErrors?.price).toBeUndefined();
    expect(insertedProduct).not.toHaveProperty('price');
    expect(redirect).toHaveBeenCalledWith(
      '/estoque/33333333-3333-4333-8333-333333333333?aviso=criado',
    );
  });

  it('omits product spec fields on create without the marker', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set('active', 'true');
    formData.set('price', '1000');
    formData.set('max_load_kg', '150');
    formData.set('ip_rating', 'IP67');
    formData.set('has_bluetooth', 'true');
    formData.set('accepts_financing', 'on');
    formData.set('features', 'ABS');

    await createProductAction(null, formData);

    const insertedProduct = query.insert.mock.calls[0]?.[0];
    for (const field of [
      'max_load_kg',
      'ip_rating',
      'has_bluetooth',
      'accepts_financing',
      'features',
    ]) {
      expect(insertedProduct).not.toHaveProperty(field);
    }
  });
});

describe('updateProductAction product specs', () => {
  beforeEach(() => {
    query.maybeSingle.mockResolvedValue({
      data: { id: '33333333-3333-4333-8333-333333333333' },
      error: null,
    });
  });

  it('omits spec fields from the update payload without the marker', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set('active', 'true');
    formData.set('max_load_kg', '150');
    formData.set('ip_rating', 'IP67');
    formData.set('has_bluetooth', 'true');
    formData.set('accepts_financing', 'on');
    formData.set('features', 'ABS');

    const result = await updateProductAction(
      '33333333-3333-4333-8333-333333333333',
      null,
      formData,
    );

    expect(result).toEqual({ ok: true });
    const updatePayload = query.update.mock.calls[0]?.[0];
    for (const field of [
      'max_load_kg',
      'ip_rating',
      'has_bluetooth',
      'accepts_financing',
      'features',
    ]) {
      expect(updatePayload).not.toHaveProperty(field);
    }
  });

  it('parses and writes all spec fields when the marker is present', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set(PRODUCT_SPEC_FIELDS_MARKER, '1');
    formData.set('max_load_kg', '150');
    formData.set('ip_rating', ' IP67 ');
    formData.set('has_bluetooth', 'none');
    formData.set('accepts_financing', 'on');
    formData.set('features', ' ABS \n\n Cruise control ');

    await updateProductAction(
      '33333333-3333-4333-8333-333333333333',
      null,
      formData,
    );

    expect(query.update).toHaveBeenCalledWith(
      expect.objectContaining({
        max_load_kg: 150,
        ip_rating: 'IP67',
        has_bluetooth: null,
        accepts_financing: true,
        features: ['ABS', 'Cruise control'],
      }),
    );
  });

  it('defaults missing financing to false when the marker is present', async () => {
    const formData = new FormData();
    formData.set('brand', 'Zenthor');
    formData.set('model', 'ZTX Pro');
    formData.set(PRODUCT_SPEC_FIELDS_MARKER, '1');

    await updateProductAction(
      '33333333-3333-4333-8333-333333333333',
      null,
      formData,
    );

    expect(query.update).toHaveBeenCalledWith(
      expect.objectContaining({ accepts_financing: false }),
    );
  });
});
