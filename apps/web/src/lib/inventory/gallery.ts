import type { MediaLibrary } from './media';
import { groupMedia, type InventoryMedia } from './media';

export const maxGallerySelection = 10;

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
      group.outOfStock && group.items.some((item) => selected.has(item.id)),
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
