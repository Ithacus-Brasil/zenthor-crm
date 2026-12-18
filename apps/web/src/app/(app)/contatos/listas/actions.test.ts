import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSavedListAction,
  deleteSavedListAction,
  renameSavedListAction,
  setSavedListSharedAction,
  updateSavedListFiltersAction,
} from './actions';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  eq: vi.fn(),
  from: vi.fn(),
  getCurrentUser: vi.fn(),
  insert: vi.fn(),
  maybeSingle: vi.fn(),
  revalidatePath: vi.fn(),
  remove: vi.fn(),
  select: vi.fn(),
  single: vi.fn(),
  update: vi.fn(),
}));
const {
  createClient,
  eq,
  from,
  getCurrentUser,
  insert,
  maybeSingle,
  revalidatePath,
  remove,
  select,
  single,
  update,
} = mocks;

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    id: '660e8400-e29b-41d4-a716-446655440000',
    permissions: ['contacts.view_all'],
  });
  insert.mockReturnThis();
  update.mockReturnThis();
  remove.mockReturnThis();
  select.mockReturnThis();
  eq.mockReturnThis();
  from.mockReturnValue({ insert, update, delete: remove });
  createClient.mockResolvedValue({ from });
});

describe('createSavedListAction', () => {
  it('creates a validated list using the signed-in user client', async () => {
    single.mockResolvedValue({
      data: { id: '770e8400-e29b-41d4-a716-446655440000' },
      error: null,
    });
    select.mockReturnValue({ single });
    insert.mockReturnValue({ select });
    from.mockReturnValue({ insert });

    await expect(
      createSavedListAction({
        name: '  Perdidos por preço  ',
        shared: true,
        filters: { cities: ['Goiânia'] },
      }),
    ).resolves.toEqual({ id: '770e8400-e29b-41d4-a716-446655440000' });

    expect(from).toHaveBeenCalledWith('saved_lists');
    expect(insert).toHaveBeenCalledWith({
      name: 'Perdidos por preço',
      shared: true,
      filters: { cities: ['Goiânia'] },
    });
    expect(revalidatePath).toHaveBeenCalledWith('/contatos');
  });

  it('rejects sharing when the user lacks contacts.view_all', async () => {
    getCurrentUser.mockResolvedValue({
      id: '660e8400-e29b-41d4-a716-446655440000',
      permissions: [],
    });

    await expect(
      createSavedListAction({ name: 'Lista', shared: true, filters: {} }),
    ).resolves.toEqual({
      error: ptBR.contacts.savedListDialog.sharePermission,
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('returns localized validation errors before writing', async () => {
    await expect(
      createSavedListAction({
        name: 'x'.repeat(81),
        shared: false,
        filters: {},
      }),
    ).resolves.toEqual({
      error: ptBR.contacts.savedListDialog.nameTooLong,
    });
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe('saved list management actions', () => {
  it('does not write invalid filters', async () => {
    await expect(
      updateSavedListFiltersAction('770e8400-e29b-41d4-a716-446655440000', {
        unknown: true,
      }),
    ).resolves.toEqual({ error: ptBR.contacts.savedListPage.saveError });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('only uses owner-scoped mutations', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: '770e8400-e29b-41d4-a716-446655440000' },
      error: null,
    });
    select.mockReturnValue({ maybeSingle });
    eq.mockReturnValue({ eq, select });
    update.mockReturnValue({ eq });
    from.mockReturnValue({ update });

    await expect(
      renameSavedListAction(
        '770e8400-e29b-41d4-a716-446655440000',
        'Lista renomeada',
      ),
    ).resolves.toEqual({ ok: true });
    expect(eq).toHaveBeenNthCalledWith(
      1,
      'id',
      '770e8400-e29b-41d4-a716-446655440000',
    );
    expect(eq).toHaveBeenNthCalledWith(
      2,
      'owner_id',
      '660e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('only allows sharing to be updated by the owner', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: '770e8400-e29b-41d4-a716-446655440000' },
      error: null,
    });
    select.mockReturnValue({ maybeSingle });
    eq.mockReturnValue({ eq, select });
    update.mockReturnValue({ eq });
    from.mockReturnValue({ update });

    await expect(
      setSavedListSharedAction('770e8400-e29b-41d4-a716-446655440000', false),
    ).resolves.toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ shared: false });
    expect(eq).toHaveBeenCalledWith(
      'owner_id',
      '660e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('rejects share updates without contacts.view_all', async () => {
    getCurrentUser.mockResolvedValue({
      id: '660e8400-e29b-41d4-a716-446655440000',
      permissions: [],
    });

    await expect(
      setSavedListSharedAction('770e8400-e29b-41d4-a716-446655440000', true),
    ).resolves.toEqual({
      error: ptBR.contacts.savedListDialog.sharePermission,
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('deletes a saved list only through the owner-scoped client query', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: '770e8400-e29b-41d4-a716-446655440000' },
      error: null,
    });
    select.mockReturnValue({ maybeSingle });
    eq.mockReturnValue({ eq, select });
    remove.mockReturnValue({ eq });
    from.mockReturnValue({ delete: remove });

    await expect(
      deleteSavedListAction('770e8400-e29b-41d4-a716-446655440000'),
    ).resolves.toEqual({ ok: true });
    expect(eq).toHaveBeenCalledWith(
      'owner_id',
      '660e8400-e29b-41d4-a716-446655440000',
    );
  });
});
