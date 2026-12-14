import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  searchTaskContactsAction,
  updateTaskStatusesAction,
} from './actions';

const mocks = vi.hoisted(() => {
  const query = {
    in: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
  };
  const pickerQuery = {
    limit: vi.fn(),
  };

  return {
    buildContactsQuery: vi.fn(),
    createClient: vi.fn(),
    from: vi.fn(),
    getCurrentUser: vi.fn(),
    pickerQuery,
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
vi.mock('@/lib/contacts/query', () => ({
  buildContactsQuery: mocks.buildContactsQuery,
}));

describe('updateTaskStatusesAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });
    mocks.query.update.mockReturnValue(mocks.query);
    mocks.query.in.mockReturnValue(mocks.query);
    mocks.query.select.mockResolvedValue({ data: [], error: null });
    mocks.pickerQuery.limit.mockResolvedValue({ data: [], error: null });
    mocks.buildContactsQuery.mockReturnValue(mocks.pickerQuery);
    mocks.from.mockReturnValue(mocks.query);
    mocks.createClient.mockResolvedValue({ from: mocks.from });
  });

  it('excludes anonymized contacts from task pickers', async () => {
    await expect(searchTaskContactsAction('Maria')).resolves.toEqual({
      contacts: [],
    });

    expect(mocks.buildContactsQuery).toHaveBeenCalledWith(expect.anything(), {
      currentUserId: 'seller-1',
      q: 'Maria',
      excludeAnonymized: true,
    });
  });

  it('returns the ids updated when only part of a group is visible', async () => {
    const updatedId = '11111111-1111-4111-8111-111111111111';
    const unavailableId = '22222222-2222-4222-8222-222222222222';
    mocks.query.select.mockResolvedValue({
      data: [{ id: updatedId, contact_id: null }],
      error: null,
    });

    await expect(
      updateTaskStatusesAction([updatedId, unavailableId], 'done'),
    ).resolves.toEqual({ ok: true, updatedIds: [updatedId] });
    expect(mocks.query.in).toHaveBeenCalledWith('id', [
      updatedId,
      unavailableId,
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/tarefas');
  });

  it('returns an error when no rows were updated', async () => {
    await expect(
      updateTaskStatusesAction(
        ['11111111-1111-4111-8111-111111111111'],
        'done',
      ),
    ).resolves.toHaveProperty('error');
  });
});
