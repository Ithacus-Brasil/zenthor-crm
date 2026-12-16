import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProductAction } from './actions';

const { createClient, from, getCurrentUser, query, redirect, revalidatePath } =
  vi.hoisted(() => {
    const query = {
      insert: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn(),
      order: vi.fn(),
      select: vi.fn(),
      single: vi.fn(),
    };
    query.insert.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.select.mockReturnValue(query);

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

    await createProductAction(null, formData);

    expect(redirect).toHaveBeenCalledWith(
      '/estoque/33333333-3333-4333-8333-333333333333?aviso=criado',
    );
    expect(revalidatePath).toHaveBeenCalledWith('/estoque');
    expect(revalidatePath).toHaveBeenCalledWith(
      '/estoque/33333333-3333-4333-8333-333333333333',
    );
  });
});
