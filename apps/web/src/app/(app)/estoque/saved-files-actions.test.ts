import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  createSavedLocationAction,
  registerSavedFileAction,
} from './saved-files-actions';

const {
  adminRemove,
  createAdminClient,
  createClient,
  getCurrentUser,
  revalidatePath,
  savedFilesInsert,
  storageInfo,
} = vi.hoisted(() => ({
  adminRemove: vi.fn(),
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
  savedFilesInsert: vi.fn(),
  storageInfo: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/inventory/saved-files-server', () => ({
  getSavedFilesPickerData: vi.fn(),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

const savedFile = {
  id: 'f7910000-0000-4000-8000-000000000101',
  title: 'Catálogo',
  category: 'catalog',
  productId: null,
  aiCanSend: false,
  fileName: 'catalogo.pdf',
  mime: 'application/pdf',
  sizeBytes: 8,
  storagePath: 'f7910000-0000-4000-8000-000000000101.pdf',
};

beforeEach(() => {
  vi.clearAllMocks();
  getCurrentUser.mockResolvedValue({
    permissions: ['inventory.edit'],
  });
  storageInfo.mockResolvedValue({
    data: { size: savedFile.sizeBytes, contentType: savedFile.mime },
    error: null,
  });
  savedFilesInsert.mockResolvedValue({ error: null });
  createClient.mockResolvedValue({
    storage: { from: vi.fn(() => ({ info: storageInfo })) },
    from: vi.fn(() => ({ insert: savedFilesInsert })),
  });
  createAdminClient.mockReturnValue({
    storage: { from: vi.fn(() => ({ remove: adminRemove })) },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('registerSavedFileAction', () => {
  it('removes the uploaded object when registration validation fails', async () => {
    const result = await registerSavedFileAction({
      ...savedFile,
      title: '   ',
    });

    expect(result).toEqual({
      ok: false,
      error: ptBR.inventory.savedFiles.saveError,
    });
    expect(adminRemove).toHaveBeenCalledWith([savedFile.storagePath]);
    expect(storageInfo).not.toHaveBeenCalled();
  });

  it('removes the uploaded object when database registration fails', async () => {
    savedFilesInsert.mockResolvedValue({
      error: { message: 'insert failed' },
    });

    const result = await registerSavedFileAction(savedFile);

    expect(result).toEqual({
      ok: false,
      error: ptBR.inventory.savedFiles.saveError,
    });
    expect(adminRemove).toHaveBeenCalledWith([savedFile.storagePath]);
  });

  it('normalizes comma-decimal coordinates before inserting a location', async () => {
    const result = await createSavedLocationAction({
      title: 'Loja de teste',
      latitude: '-16,6869',
      longitude: '-49,2648',
    });

    expect(result).toEqual({ ok: true });
    expect(savedFilesInsert).toHaveBeenCalledWith({
      title: 'Loja de teste',
      category: 'location',
      kind: 'location',
      location: {
        latitude: -16.6869,
        longitude: -49.2648,
      },
    });
  });
});
