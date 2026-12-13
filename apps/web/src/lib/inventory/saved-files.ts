import { ptBR } from '@/lib/i18n/pt-BR';

export const SAVED_FILE_MAX_BYTES = 50 * 1024 * 1024;

export const savedFileMimeTypes = [
  'application/pdf',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/3gpp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

export const savedFileCategories = [
  'catalog',
  'spec_sheet',
  'video',
  'location',
  'other',
] as const;

export type SavedFileCategory = (typeof savedFileCategories)[number];
export type SavedFileKind = 'file' | 'location';
export type SavedFileCategoryFilter = 'all' | SavedFileCategory;
export type SavedFileLocation = {
  latitude: number;
  longitude: number;
  name: string | null;
  address: string | null;
};
export type SavedFilePickerItem = {
  id: string;
  title: string;
  category: SavedFileCategory;
  kind: SavedFileKind;
  product_id: string | null;
  product_label: string | null;
  storage_path: string | null;
  mime: string | null;
  size_bytes: number | null;
  file_name: string | null;
  location: SavedFileLocation | null;
  signed_url: string | null;
};

export type SavedFileLike = {
  category: SavedFileCategory;
  kind: SavedFileKind;
  mime: string | null;
  size_bytes: number | null;
};

const savedFileExtensions: Record<(typeof savedFileMimeTypes)[number], string> =
  {
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/3gpp': '3gp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  };

export function isAllowedSavedFileMime(mime: string) {
  return savedFileMimeTypes.includes(
    mime.toLowerCase() as (typeof savedFileMimeTypes)[number],
  );
}

export function isSavedFileCategory(value: string): value is SavedFileCategory {
  return savedFileCategories.includes(value as SavedFileCategory);
}

export function isValidStoredSavedFile(
  info: { size?: number; contentType?: string } | null,
  mime: string,
  sizeBytes: number,
) {
  return (
    isAllowedSavedFileMime(mime) &&
    info !== null &&
    typeof info.size === 'number' &&
    Number.isFinite(info.size) &&
    info.size === sizeBytes &&
    sizeBytes >= 0 &&
    sizeBytes <= SAVED_FILE_MAX_BYTES &&
    typeof info.contentType === 'string' &&
    info.contentType.toLowerCase() === mime.toLowerCase()
  );
}

export function savedFileExtension(
  mime: string,
  fileName?: string,
): string | null {
  const originalExtension = fileName?.match(/\.([a-zA-Z0-9]{1,10})$/)?.[1];
  if (originalExtension) return originalExtension.toLowerCase();

  return (
    savedFileExtensions[
      mime.toLowerCase() as (typeof savedFileMimeTypes)[number]
    ] ?? null
  );
}

export function savedFileUploadDefaults(file: Pick<File, 'name' | 'type'>) {
  return {
    title: file.name.replace(/\.[^.]+$/, '').slice(0, 120),
    category: file.type.toLowerCase().startsWith('video/')
      ? ('video' as const)
      : file.type.toLowerCase() === 'text/plain'
        ? ('other' as const)
        : ('catalog' as const),
  };
}

export function savedFileTypeLabel(file: Pick<SavedFileLike, 'kind' | 'mime'>) {
  if (file.kind === 'location')
    return ptBR.inventory.savedFiles.fileTypeLocation;
  if (file.mime === 'application/pdf')
    return ptBR.inventory.savedFiles.fileTypePdf;
  if (file.mime === 'text/plain')
    return ptBR.inventory.savedFiles.fileTypeText;
  if (
    file.mime ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return ptBR.inventory.savedFiles.fileTypeDocument;
  }
  if (
    file.mime ===
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return ptBR.inventory.savedFiles.fileTypeSpreadsheet;
  }
  if (file.mime?.startsWith('image/')) {
    return ptBR.inventory.savedFiles.fileTypeImage;
  }
  if (file.mime?.startsWith('video/')) {
    return ptBR.inventory.savedFiles.fileTypeVideo;
  }
  return ptBR.inventory.savedFiles.fileTypeDocument;
}

export function savedFileIconKind(file: Pick<SavedFileLike, 'kind' | 'mime'>) {
  if (file.kind === 'location') return 'location';
  if (file.mime?.startsWith('video/')) return 'video';
  if (file.mime?.startsWith('image/')) return 'image';
  return 'document';
}

export function formatSavedFileSize(sizeBytes: number | null) {
  if (sizeBytes === null) return '—';
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${new Intl.NumberFormat('pt-BR', {
      maximumFractionDigits: 1,
    }).format(sizeBytes / 1024)} KB`;
  }
  return `${new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(sizeBytes / (1024 * 1024))} MB`;
}

export function countSavedFileCategories<
  T extends Pick<SavedFileLike, 'category'>,
>(files: readonly T[]) {
  return {
    all: files.length,
    catalog: files.filter((file) => file.category === 'catalog').length,
    spec_sheet: files.filter((file) => file.category === 'spec_sheet').length,
    video: files.filter((file) => file.category === 'video').length,
    location: files.filter((file) => file.category === 'location').length,
    other: files.filter((file) => file.category === 'other').length,
  };
}

export function filterSavedFilesByCategory<
  T extends Pick<SavedFileLike, 'category'>,
>(files: readonly T[], category: SavedFileCategoryFilter) {
  return category === 'all'
    ? [...files]
    : files.filter((file) => file.category === category);
}

export function parseSavedCoordinate(value: unknown): number | null {
  const coordinate =
    typeof value === 'number'
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : '';
  if (!coordinate) return null;

  const normalized = /^[+-]?\d+,\d+$/.test(coordinate)
    ? coordinate.replace(',', '.')
    : coordinate;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) return null;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function coordinatesFrom(value: string) {
  const match = value.match(
    /(-?\d+(?:[.,]\d+)?)\s*,\s*(-?\d+(?:[.,]\d+)?)/,
  );
  if (!match) return null;

  const latitude = parseSavedCoordinate(match[1]);
  const longitude = parseSavedCoordinate(match[2]);
  if (
    latitude === null ||
    longitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return { latitude, longitude };
}

export function parseMapsLink(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const dataSegment =
    url.pathname.split('/data=')[1] ?? url.searchParams.get('data') ?? '';
  const pinnedCoordinates = dataSegment.match(
    /!3d(-?\d+(?:[.,]\d+)?)!4d(-?\d+(?:[.,]\d+)?)/,
  );
  if (pinnedCoordinates) {
    return coordinatesFrom(`${pinnedCoordinates[1]},${pinnedCoordinates[2]}`);
  }

  for (const parameter of ['q', 'query', 'll']) {
    const queryCoordinates = url.searchParams.get(parameter);
    if (!queryCoordinates) continue;
    const coordinates = coordinatesFrom(queryCoordinates);
    if (coordinates) return coordinates;
  }

  const atCoordinates = url.href.match(
    /@(-?\d+(?:[.,]\d+)?),(-?\d+(?:[.,]\d+)?)/,
  );
  return atCoordinates
    ? coordinatesFrom(`${atCoordinates[1]},${atCoordinates[2]}`)
    : null;
}
