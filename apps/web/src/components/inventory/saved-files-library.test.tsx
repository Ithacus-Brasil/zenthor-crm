// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedFilesLibrary } from './saved-files-library';
import { ptBR } from '@/lib/i18n/pt-BR';

const { push, refresh, upload, createSavedLocation } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  upload: vi.fn(),
  createSavedLocation: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  createSavedFileDownloadUrlAction: vi.fn(),
  createSavedLocationAction: createSavedLocation,
  deleteSavedFileAction: vi.fn(),
  registerSavedFileAction: vi.fn(),
  setSavedFileAiCanSendAction: vi.fn(),
  updateSavedFileAction: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/conversations/media-upload', () => ({
  uploadConversationMedia: upload,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function renderLibrary() {
  return render(
    <SavedFilesLibrary
      initialFiles={[]}
      products={[]}
      canManage
      storeName=""
      storeAddress=""
      selectedCategory="all"
    />,
  );
}

function headerUploadButton() {
  const [button] = screen.getAllByRole('button', {
    name: ptBR.inventory.savedFiles.upload,
  });
  if (!button) throw new Error('Upload button is missing.');
  return button;
}

describe('SavedFilesLibrary layout', () => {
  it('places the upload action beside Estoque above the tabs', () => {
    renderLibrary();

    const title = screen.getByRole('heading', { name: ptBR.inventory.title });
    const uploadButton = headerUploadButton();

    expect(title.parentElement?.contains(uploadButton)).toBe(true);
    expect(
      screen.getByRole('navigation', {
        name: ptBR.inventory.sectionTabs,
      }).textContent,
    ).toContain(ptBR.inventory.savedFiles.tab);
  });

  it('shows the empty state with the category chips and an upload action', () => {
    renderLibrary();

    expect(
      screen.getByRole('heading', {
        name: ptBR.inventory.savedFiles.emptyTitle,
      }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('button', {
        name: ptBR.inventory.savedFiles.upload,
      }),
    ).toHaveLength(2);
    expect(
      screen
        .getByRole('button', { name: /Todos/ })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('uses one dashed upload drop zone that opens the file chooser by keyboard', async () => {
    const user = userEvent.setup();
    renderLibrary();

    await user.click(headerUploadButton());

    const dropZone = screen.getByRole('button', {
      name: ptBR.inventory.savedFiles.dropFiles,
    });
    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    const openFileChooser = vi
      .spyOn(fileInput!, 'click')
      .mockImplementation(() => {});

    expect(
      screen.getAllByRole('button', {
        name: ptBR.inventory.savedFiles.dropFiles,
      }),
    ).toHaveLength(1);

    dropZone.focus();
    await user.keyboard('{Enter}');

    expect(openFileChooser).toHaveBeenCalledOnce();
  });

  it('validates all upload titles before uploading any file', async () => {
    const user = userEvent.setup();
    renderLibrary();

    await user.click(headerUploadButton());
    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput!, [
      new File(['document'], 'catalogo.pdf', { type: 'application/pdf' }),
      new File(['document'], 'ficha.pdf', { type: 'application/pdf' }),
    ]);

    const titleInputs = await screen.findAllByLabelText(
      ptBR.inventory.savedFiles.fileTitle,
    );
    await user.clear(titleInputs[1]!);
    await user.click(
      screen.getByRole('button', { name: ptBR.inventory.savedFiles.save }),
    );

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert').textContent).toContain(
      ptBR.inventory.savedFiles.titleRequired,
    );
    expect(upload).not.toHaveBeenCalled();
  });

  it('normalizes comma-decimal coordinates before saving a location', async () => {
    const user = userEvent.setup();
    createSavedLocation.mockResolvedValue({ ok: true });
    renderLibrary();

    await user.click(headerUploadButton());
    await user.click(
      screen.getByRole('radio', {
        name: ptBR.inventory.savedFiles.addLocation,
      }),
    );
    await user.type(
      screen.getByLabelText(ptBR.inventory.savedFiles.fileTitle),
      'Loja de teste',
    );
    await user.type(
      screen.getByLabelText(ptBR.inventory.savedFiles.latitude),
      '-16,6869',
    );
    await user.type(
      screen.getByLabelText(ptBR.inventory.savedFiles.longitude),
      '-49,2648',
    );
    await user.click(
      screen.getByRole('button', { name: ptBR.inventory.savedFiles.save }),
    );

    expect(createSavedLocation).toHaveBeenCalledWith({
      title: 'Loja de teste',
      name: '',
      address: '',
      latitude: -16.6869,
      longitude: -49.2648,
    });
  });
});
