import type { MediaLibrary } from './media';
import { groupMedia, type InventoryMedia } from './media';
import type {
  SavedFileCategory,
  SavedFileLocation,
  SavedFilePickerItem,
} from './saved-files';
import { ptBR } from '@/lib/i18n/pt-BR';

export const maxGallerySelection = 10;

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

export function matchesPickerSearch(query: string, searchableText: string) {
  const tokens = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const normalizedText = normalizeSearch(searchableText);
  return tokens.every((token) => normalizedText.includes(token));
}

export type GalleryMediaItem = InventoryMedia & {
  productBrand: string;
  productModel: string;
  productVersion: string | null;
  color: string | null;
  outOfStock: boolean;
  selectionGroup: string;
};

export type GalleryMediaGroup = {
  key: string;
  productId: string;
  modelLabel: string;
  label: string;
  quantity: number | null;
  outOfStock: boolean;
  items: GalleryMediaItem[];
};

export type GallerySendItem = GalleryMediaItem & { caption: string };

export type ConversationPickerSendItem =
  | (GallerySendItem & { selectionKind: 'photo' })
  | {
      selectionKind: 'saved_file' | 'location';
      id: string;
      savedFileId: string;
      title: string;
      category: SavedFileCategory;
      productId: string | null;
      productLabel: string | null;
      storagePath: string | null;
      type: 'image' | 'video' | 'document' | 'location';
      mime: string | null;
      sizeBytes: number | null;
      fileName: string | null;
      signedUrl: string | null;
      location: SavedFileLocation | null;
    };

export type SavedFilePickerTab = 'documents' | 'videos' | 'locations';

export type SavedFilePickerGroup = {
  key: string;
  label: string;
  items: SavedFilePickerItem[];
};

export function filterSavedFilesForPicker(
  files: readonly SavedFilePickerItem[],
  tab: SavedFilePickerTab,
  productId = 'all',
) {
  return files.filter((file) => {
    const matchesTab =
      tab === 'documents'
        ? file.category === 'catalog' || file.category === 'spec_sheet'
        : tab === 'videos'
          ? file.category === 'video'
          : file.category === 'location' || file.category === 'other';
    const matchesProduct =
      productId === 'all' ||
      file.product_id === null ||
      file.product_id === productId;
    return matchesTab && matchesProduct;
  });
}

export function groupSavedFilesForPicker(
  files: readonly SavedFilePickerItem[],
  productLabels: ReadonlyMap<string, string>,
): SavedFilePickerGroup[] {
  const groups = new Map<string, SavedFilePickerGroup>();
  for (const file of files) {
    const key = file.product_id ?? 'all';
    const label = file.product_id
      ? (productLabels.get(file.product_id) ?? 'Modelo')
      : 'Todos os modelos';
    const group = groups.get(key) ?? { key, label, items: [] };
    group.items.push(file);
    groups.set(key, group);
  }
  return [...groups.values()].sort((first, second) => {
    if (first.key === 'all') return -1;
    if (second.key === 'all') return 1;
    return first.label.localeCompare(second.label, 'pt-BR');
  });
}

export function savedFileMessageType(
  file: Pick<SavedFilePickerItem, 'kind' | 'mime'>,
): 'image' | 'video' | 'document' | 'location' {
  if (file.kind === 'location') return 'location';
  if (file.mime?.startsWith('image/')) return 'image';
  if (file.mime?.startsWith('video/')) return 'video';
  return 'document';
}

export function pickerSelectionCountLabel(count: number) {
  return `${count} ${
    count === 1
      ? ptBR.inventory.savedFiles.selectedSingular
      : ptBR.inventory.savedFiles.selectedPlural
  }`;
}

export function pickerSendButtonLabel(
  items: readonly Pick<ConversationPickerSendItem, 'selectionKind'>[],
) {
  const isPhotoOnly = items.every((item) => item.selectionKind === 'photo');
  const count = items.length;
  if (isPhotoOnly) {
    return count === 1
      ? ptBR.inventory.savedFiles.sendPhotosSingular
      : ptBR.inventory.savedFiles.sendPhotosPlural.replace(
          '{count}',
          String(count),
        );
  }
  return count === 1
    ? ptBR.inventory.savedFiles.sendItemsSingular
    : ptBR.inventory.savedFiles.sendItemsPlural.replace(
        '{count}',
        String(count),
      );
}

export function groupGalleryMedia(library: MediaLibrary): GalleryMediaGroup[] {
  return library.flatMap((product) => {
    const imageMedia = product.media.filter((item) => item.kind === 'image');

    return groupMedia(imageMedia, product.variants)
      .filter(({ items }) => items.length > 0)
      .map((group) => {
        const variant =
          group.key === 'general'
            ? null
            : (product.variants.find(({ id }) => id === group.key) ?? null);
        const label = group.key === 'general' ? 'Geral' : group.label;
        const name = product.model;
        const searchableModel = `${product.model}${
          product.version ? ` ${product.version}` : ''
        }`;
        const selectionGroup = `${product.id}:${group.key}`;
        const outOfStock = variant?.quantity === 0;

        return {
          key: selectionGroup,
          productId: product.id,
          modelLabel: searchableModel,
          label: `${name} · ${label}`,
          quantity: variant?.quantity ?? null,
          outOfStock,
          items: group.items.map((item) => ({
            ...item,
            productBrand: product.brand,
            productModel: product.model,
            productVersion: product.version,
            color: variant?.color ?? null,
            outOfStock,
            selectionGroup,
          })),
        };
      });
  });
}

export function toggleGallerySelection(
  selectedIds: readonly string[],
  mediaId: string,
  limit = maxGallerySelection,
) {
  if (selectedIds.includes(mediaId)) {
    return {
      selectedIds: selectedIds.filter((id) => id !== mediaId),
      limitReached: false,
    };
  }

  if (selectedIds.length >= limit) {
    return { selectedIds: [...selectedIds], limitReached: true };
  }

  return { selectedIds: [...selectedIds, mediaId], limitReached: false };
}

export function shouldConfirmGallerySend(
  selectedIds: readonly string[],
  groups: readonly GalleryMediaGroup[],
) {
  const selected = new Set(selectedIds);
  return groups.some(
    (group) =>
      group.outOfStock &&
      group.items.some(
        (item) => selected.has(item.id) || selected.has(`photo:${item.id}`),
      ),
  );
}

export function buildGalleryCaptions(
  selected: readonly GalleryMediaItem[],
  enabled: boolean,
) {
  const captionedGroups = new Set<string>();

  return selected.map((item) => {
    if (!enabled || captionedGroups.has(item.selectionGroup)) return '';
    captionedGroups.add(item.selectionGroup);

    const model =
      `${item.productBrand} ${item.productModel}` +
      (item.productVersion ? ` ${item.productVersion}` : '');
    return model + (item.color ? ` · ${item.color}` : '');
  });
}
