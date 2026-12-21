// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { loadConversationGalleryAction } from '@/app/(app)/conversas/gallery-actions';
import type { SavedFilePickerItem } from '@/lib/inventory/saved-files';
import {
  AutomationImagesField,
  type AutomationImage,
} from './automation-images-field';

const mocks = vi.hoisted(() => ({
  loadGallery: vi.fn(),
  loadSavedFiles: vi.fn(),
  saveImages: vi.fn(),
  refresh: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: mocks.loadGallery,
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  loadConversationSavedFilesAction: mocks.loadSavedFiles,
}));

vi.mock('@/app/(app)/ajustes/automation-messages-actions', () => ({
  setAutomationMessageImagesAction: mocks.saveImages,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
}));

type GalleryData = Awaited<ReturnType<typeof loadConversationGalleryAction>>;

function galleryMedia(id: string) {
  return {
    id,
    kind: 'image',
    signedUrl: '',
    product_id: 'product-1',
    storage_path: `${id}.jpg`,
  };
}

const gallery: GalleryData = [
  {
    id: 'product-1',
    brand: 'Zenthor',
    model: 'ZTX',
    version: null,
    variants: [],
    media: [galleryMedia('gallery-1'), galleryMedia('gallery-2')],
  },
] as unknown as GalleryData;

const savedFile: SavedFilePickerItem = {
  id: 'saved-file-1',
  title: 'Foto salva',
  category: 'catalog',
  kind: 'file',
  product_id: null,
  product_label: null,
  storage_path: 'saved/photo.jpg',
  mime: 'image/jpeg',
  size_bytes: 100,
  file_name: 'photo.jpg',
  location: null,
  signed_url: '',
};

function configuredImage(id: string): AutomationImage {
  return {
    id,
    kind: 'product_media',
    label: `Imagem ${id}`,
    signedUrl: null,
  };
}

async function openPicker() {
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar imagens' }));
  await screen.findByText('Fotos dos produtos');
}

beforeEach(() => {
  mocks.loadGallery.mockResolvedValue(gallery);
  mocks.loadSavedFiles.mockResolvedValue([savedFile]);
  mocks.saveImages.mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AutomationImagesField', () => {
  it('adds selected product photos', async () => {
    render(<AutomationImagesField canEdit code="M7" images={[]} />);
    await openPicker();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Zenthor ZTX · Foto do produto 1',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));

    await waitFor(() =>
      expect(mocks.saveImages).toHaveBeenCalledWith('M7', [
        { id: 'gallery-1', kind: 'product_media' },
      ]),
    );
    expect(mocks.notifySuccess).toHaveBeenCalledWith('Imagens salvas.');
  });

  it('does not save an image that became attached after selection', async () => {
    const { rerender } = render(
      <AutomationImagesField canEdit code="M7" images={[]} />,
    );
    await openPicker();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Zenthor ZTX · Foto do produto 1',
      }),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Zenthor ZTX · Foto do produto 2',
      }),
    );
    rerender(
      <AutomationImagesField
        canEdit
        code="M7"
        images={[configuredImage('gallery-1')]}
      />,
    );

    const attachedOption = screen.getByRole('button', {
      name: 'Zenthor ZTX · Foto do produto 1',
    });
    expect(attachedOption.getAttribute('aria-pressed')).toBe('true');
    expect((attachedOption as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));

    await waitFor(() =>
      expect(mocks.saveImages).toHaveBeenCalledWith('M7', [
        { id: 'gallery-1', kind: 'product_media' },
        { id: 'gallery-2', kind: 'product_media' },
      ]),
    );
  });

  it('adds image-MIME saved files', async () => {
    render(<AutomationImagesField canEdit code="M8" images={[]} />);
    await openPicker();

    fireEvent.click(screen.getByRole('button', { name: 'Foto salva' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));

    await waitFor(() =>
      expect(mocks.saveImages).toHaveBeenCalledWith('M8', [
        { id: 'saved-file-1', kind: 'saved_file' },
      ]),
    );
  });

  it('removes configured images', async () => {
    render(
      <AutomationImagesField
        canEdit
        code="M5"
        images={[configuredImage('current-image')]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remover imagem' }));

    await waitFor(() =>
      expect(mocks.saveImages).toHaveBeenCalledWith('M5', []),
    );
    expect(mocks.notifySuccess).toHaveBeenCalledWith('Imagens salvas.');
  });

  it('limits selection to the remaining slots', async () => {
    render(
      <AutomationImagesField
        canEdit
        code="M9"
        images={[
          configuredImage('existing-1'),
          configuredImage('existing-2'),
          configuredImage('existing-3'),
          configuredImage('existing-4'),
        ]}
      />,
    );
    await openPicker();
    const options = screen.getAllByRole('button', {
      name: /Zenthor ZTX · Foto do produto/,
    });

    fireEvent.click(options[0]!);

    expect((options[1] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() =>
      expect(mocks.saveImages).toHaveBeenCalledWith('M9', [
        { id: 'existing-1', kind: 'product_media' },
        { id: 'existing-2', kind: 'product_media' },
        { id: 'existing-3', kind: 'product_media' },
        { id: 'existing-4', kind: 'product_media' },
        { id: 'gallery-1', kind: 'product_media' },
      ]),
    );
  });

  it('reverts the optimistic change when saving fails', async () => {
    mocks.saveImages.mockResolvedValueOnce({ error: 'Falha ao salvar.' });
    render(
      <AutomationImagesField
        canEdit
        code="M11"
        images={[configuredImage('current-image')]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remover imagem' }));

    await waitFor(() =>
      expect(mocks.notifyError).toHaveBeenCalledWith('Falha ao salvar.'),
    );
    expect(
      screen.getByRole('button', { name: 'Remover imagem' }),
    ).not.toBeNull();
    expect(mocks.notifyError).toHaveBeenCalledWith('Falha ao salvar.');
  });

  it('disables adding and removing without templates.edit', () => {
    render(
      <AutomationImagesField
        canEdit={false}
        code="M10"
        images={[configuredImage('current-image')]}
      />,
    );

    expect(
      (
        screen.getByRole('button', {
          name: 'Adicionar imagens',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Remover imagem',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(mocks.saveImages).not.toHaveBeenCalled();
  });
});
