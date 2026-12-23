import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markVisitNoShowAction, searchVisitContactsAction } from './actions';

const mocks = vi.hoisted(() => {
  const query = {
    eq: vi.fn(),
    maybeSingle: vi.fn(),
    select: vi.fn(),
  };
  query.eq.mockReturnValue(query);
  query.select.mockReturnValue(query);

  return {
    buildContactsQuery: vi.fn(),
    createClient: vi.fn(),
    from: vi.fn(),
    getCurrentUser: vi.fn(),
    pickerQuery: { not: vi.fn(), range: vi.fn() },
    query,
    revalidatePath: vi.fn(),
    rpc: vi.fn(),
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

describe('searchVisitContactsAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.pickerQuery.range.mockResolvedValue({ data: [], error: null });
    mocks.pickerQuery.not.mockReturnValue(mocks.pickerQuery);
    mocks.buildContactsQuery.mockReturnValue(mocks.pickerQuery);
    mocks.from.mockReturnValue(mocks.query);
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.createClient.mockResolvedValue({
      from: mocks.from,
      rpc: mocks.rpc,
    });
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: [],
    });
  });

  it('excludes anonymized contacts from visit pickers', async () => {
    await expect(searchVisitContactsAction('Maria')).resolves.toEqual({
      contacts: [],
    });

    expect(mocks.buildContactsQuery).toHaveBeenCalledWith(expect.anything(), {
      currentUserId: 'seller-1',
      q: 'Maria',
      excludeAnonymized: true,
    });
    expect(mocks.pickerQuery.not).toHaveBeenCalledWith(
      'assignee_user_id',
      'is',
      null,
    );
  });

  it('does not filter unassigned contacts when the user can claim', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: ['contacts.claim'],
    });

    await searchVisitContactsAction('Maria');

    expect(mocks.pickerQuery.not).not.toHaveBeenCalled();
  });

  it('does not filter unassigned contacts when the user can reassign', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 'seller-1',
      permissions: ['contacts.reassign'],
    });

    await searchVisitContactsAction('Maria');

    expect(mocks.pickerQuery.not).not.toHaveBeenCalled();
  });

  it('treats a no-show without a task as a successful result', async () => {
    const visitId = '00000000-0000-4000-8000-000000000001';

    await expect(markVisitNoShowAction(visitId)).resolves.toEqual({
      ok: true,
      taskId: null,
    });

    expect(mocks.rpc).toHaveBeenCalledWith('mark_visit_no_show', {
      p_visit_id: visitId,
    });
  });
});
