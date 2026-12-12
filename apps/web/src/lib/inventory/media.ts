import type { Tables } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

const mediaExtensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
} as const;

const mediaMimesByExtension: Record<string, keyof typeof mediaExtensions> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
};

export type AllowedMediaMime = keyof typeof mediaExtensions;
export type MediaKind = 'image' | 'video';

export type InventoryMedia = Tables<'product_media'> & {
  signedUrl: string;
};

export type MediaVariant = Pick<
  Tables<'product_variants'>,
  'id' | 'color' | 'color_hex' | 'quantity'
>;

export type MediaLibraryProduct = Pick<
  Tables<'products'>,
  'id' | 'brand' | 'model' | 'version'
> & {
  variants: MediaVariant[];
  media: InventoryMedia[];
};

export type MediaLibrary = MediaLibraryProduct[];

export type PickedMedia = {
  id: string;
  productId: string;
  variantId: string | null;
  storagePath: string;
  mime: string;
  kind: MediaKind;
  signedUrl: string;
};

export type MediaGroup = {
  key: 'general' | (string & {});
  label: string;
  items: InventoryMedia[];
};

type MediaPositionItem = Pick<Tables<'product_media'>, 'id' | 'position'>;
type MediaMoveDirection = 'left' | 'right';

export function isAllowedMediaMime(mime: string) {
  return Object.hasOwn(mediaExtensions, mime.toLowerCase());
}

export function mediaKindFromMime(mime: string): MediaKind {
  const normalizedMime = mime.toLowerCase();

  if (!isAllowedMediaMime(normalizedMime)) {
    throw new Error(ptBR.inventory.media.invalidType);
  }

  return normalizedMime === 'video/mp4' ? 'video' : 'image';
}

export function validateInventoryPhotoFiles(
  files: readonly Pick<File, 'size' | 'type'>[],
) {
  if (
    files.some(
      (file) => !['image/jpeg', 'image/png'].includes(file.type.toLowerCase()),
    )
  ) {
    return ptBR.inventory.media.photoTypeRequired;
  }

  if (files.some((file) => file.size > 10 * 1024 * 1024)) {
    return ptBR.inventory.media.imageTooLarge;
  }

  return null;
}

export function maxBytesFor(mime: string) {
  const normalizedMime = mime.toLowerCase();

  if (!isAllowedMediaMime(normalizedMime)) {
    throw new Error(ptBR.inventory.media.invalidType);
  }

  return normalizedMime === 'video/mp4' ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
}

export function isValidStoredMediaObject(
  info: { size?: number; contentType?: string } | null,
  mime: string,
) {
  if (!info || !isAllowedMediaMime(mime)) {
    return false;
  }

  return (
    typeof info.size === 'number' &&
    Number.isFinite(info.size) &&
    info.size >= 0 &&
    info.size <= maxBytesFor(mime) &&
    typeof info.contentType === 'string' &&
    info.contentType.toLowerCase() === mime.toLowerCase()
  );
}

export function reorderPositions(
  items: readonly MediaPositionItem[],
  id: string,
  direction: MediaMoveDirection,
) {
  const reordered = [...items];
  const currentIndex = reordered.findIndex((item) => item.id === id);

  if (currentIndex < 0) {
    return [];
  }

  const nextIndex = currentIndex + (direction === 'left' ? -1 : 1);

  if (nextIndex >= 0 && nextIndex < reordered.length) {
    const currentItem = reordered[currentIndex];
    const nextItem = reordered[nextIndex];

    if (currentItem && nextItem) {
      reordered[currentIndex] = nextItem;
      reordered[nextIndex] = currentItem;
    }
  }

  return reordered.flatMap((item, index) =>
    item.position === index ? [] : [{ id: item.id, position: index }],
  );
}

export function buildMediaPath(
  productId: string,
  fileName: string | Pick<File, 'name' | 'type'>,
) {
  const mime =
    typeof fileName === 'string'
      ? mediaMimesByExtension[fileName.split('.').pop()?.toLowerCase() ?? '']
      : fileName.type.toLowerCase();

  if (!mime || !isAllowedMediaMime(mime)) {
    throw new Error(ptBR.inventory.media.invalidType);
  }

  const extension = mediaExtensions[mime as AllowedMediaMime];

  return `products/${productId}/${globalThis.crypto.randomUUID()}.${extension}`;
}

function sortMediaByPosition(media: readonly InventoryMedia[]) {
  return [...media].sort(
    (left, right) =>
      left.position - right.position ||
      left.created_at.localeCompare(right.created_at),
  );
}

export function mediaForGroup(
  media: readonly InventoryMedia[],
  key: MediaGroup['key'],
) {
  return sortMediaByPosition(
    media.filter((item) =>
      key === 'general' ? item.variant_id === null : item.variant_id === key,
    ),
  );
}

export function groupMedia(
  media: readonly InventoryMedia[],
  variants: readonly MediaVariant[],
): MediaGroup[] {
  const sortedVariants = [...variants].sort((left, right) =>
    left.color.localeCompare(right.color, 'pt-BR'),
  );

  return [
    {
      key: 'general',
      label: ptBR.inventory.media.general,
      items: mediaForGroup(media, 'general'),
    },
    ...sortedVariants.map((variant) => ({
      key: variant.id,
      label: variant.color,
      items: mediaForGroup(media, variant.id),
    })),
  ];
}
