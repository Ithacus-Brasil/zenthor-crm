import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuickReplyAction } from './quick-replies-actions';

const mocks = vi.hoisted(() => {
  const query = {
    eq: vi.fn(),
    insert: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(),
    order: vi.fn(),
    select: vi.fn(),
  };

  return {
    createClient: vi.fn(),
    getCurrentUser: vi.fn(),
    query,
    revalidatePath: vi.fn(),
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

describe('quick reply actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'manager-1',
      permissions: ['templates.edit'],
    });
    mocks.query.eq.mockReturnValue(mocks.query);
    mocks.query.insert.mockResolvedValue({ error: null });
    mocks.query.limit.mockReturnValue(mocks.query);
    mocks.query.maybeSingle.mockResolvedValue({
      data: { position: 3 },
      error: null,
    });
    mocks.query.order.mockReturnValue(mocks.query);
    mocks.query.select.mockReturnValue(mocks.query);
    mocks.createClient.mockResolvedValue({
      from: vi.fn(() => mocks.query),
    });
  });

  it('saves an accented shortcut, title, and body', async () => {
    const formData = new FormData();
    formData.set('shortcut', 'preço');
    formData.set('title', 'Ação amanhã é ótima');
    formData.set('body', 'Ação para amanhã é ótima.');
    formData.set('active', 'true');

    await expect(createQuickReplyAction(null, formData)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.query.insert).toHaveBeenCalledWith({
      shortcut: 'preço',
      title: 'Ação amanhã é ótima',
      body: 'Ação para amanhã é ótima.',
      active: true,
      kind: 'quick_reply',
      position: 4,
    });
  });
});
