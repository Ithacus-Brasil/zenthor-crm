import 'server-only';

import { createClient } from '@/lib/supabase/server';
import type {
  SavedFileCategory,
  SavedFileKind,
  SavedFileLocation,
  SavedFilePickerItem,
} from '@/lib/inventory/saved-files';

export type SavedFileLibraryItem = {
  id: string;
  title: string;
  category: SavedFileCategory;
  kind: SavedFileKind;
  productId: string | null;
  productLabel: string | null;
  storagePath: string | null;
  mime: string | null;
  sizeBytes: number | null;
  fileName: string | null;
  location: SavedFileLocation | null;
  aiCanSend: boolean;
  createdBy: string | null;
  creatorFirstName: string | null;
  monthlySends: number;
};

function readLocation(value: unknown): SavedFileLocation | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const location = value as Record<string, unknown>;
  if (
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number'
  ) {
    return null;
  }

  return {
    latitude: location.latitude,
    longitude: location.longitude,
    name: typeof location.name === 'string' ? location.name : null,
    address: typeof location.address === 'string' ? location.address : null,
  };
}

export async function getSavedFilesPageData() {
  const supabase = await createClient();
  const [
    { data: savedFiles, error: savedFilesError },
    { data: products, error: productsError },
    { data: sendCounts, error: sendCountsError },
    { data: storeSettings, error: storeSettingsError },
  ] = await Promise.all([
    supabase
      .from('saved_files')
      .select(
        'id, title, category, kind, product_id, storage_path, mime, size_bytes, file_name, location, ai_can_send, created_by',
      )
      .order('created_at', { ascending: false }),
    supabase.from('products').select('id, model, version').order('model'),
    supabase.rpc('saved_file_send_counts'),
    supabase
      .from('store_settings')
      .select('store_name, address')
      .eq('id', 1)
      .maybeSingle(),
  ]);
  if (savedFilesError) throw savedFilesError;
  if (productsError) throw productsError;
  if (sendCountsError) throw sendCountsError;
  if (storeSettingsError) throw storeSettingsError;

  const creatorIds = [
    ...new Set(
      (savedFiles ?? []).flatMap((file) =>
        file.created_by ? [file.created_by] : [],
      ),
    ),
  ];
  const { data: profiles, error: profilesError } =
    creatorIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', creatorIds)
      : { data: [], error: null };
  if (profilesError) throw profilesError;

  const productById = new Map(
    (products ?? []).map((product) => [product.id, product] as const),
  );
  const firstNameById = new Map(
    (profiles ?? []).map(
      (profile) =>
        [profile.id, profile.full_name.trim().split(/\s+/)[0] ?? ''] as const,
    ),
  );
  const sendsByFileId = new Map(
    (sendCounts ?? []).map((entry) => [
      entry.saved_file_id,
      Number(entry.sends),
    ]),
  );
  const items: SavedFileLibraryItem[] = (savedFiles ?? []).map((file) => {
    const product = file.product_id
      ? productById.get(file.product_id)
      : undefined;
    return {
      id: file.id,
      title: file.title,
      category: file.category,
      kind: file.kind,
      productId: file.product_id,
      productLabel: product
        ? [product.model, product.version].filter(Boolean).join(' / ')
        : null,
      storagePath: file.storage_path,
      mime: file.mime,
      sizeBytes: file.size_bytes,
      fileName: file.file_name,
      location: readLocation(file.location),
      aiCanSend: file.ai_can_send,
      createdBy: file.created_by,
      creatorFirstName: file.created_by
        ? (firstNameById.get(file.created_by) ?? null)
        : null,
      monthlySends: sendsByFileId.get(file.id) ?? 0,
    };
  });

  return {
    files: items,
    products: (products ?? []).map((product) => ({
      id: product.id,
      label: [product.model, product.version].filter(Boolean).join(' / '),
    })),
    storeName: storeSettings?.store_name ?? '',
    storeAddress: storeSettings?.address ?? '',
  };
}

export async function getSavedFilesPickerData(): Promise<
  SavedFilePickerItem[]
> {
  const supabase = await createClient();
  const [
    { data: savedFiles, error: savedFilesError },
    { data: products, error: productsError },
  ] = await Promise.all([
    supabase
      .from('saved_files')
      .select(
        'id, title, category, kind, product_id, storage_path, mime, size_bytes, file_name, location',
      )
      .order('title'),
    supabase.from('products').select('id, model, version'),
  ]);
  if (savedFilesError) throw savedFilesError;
  if (productsError) throw productsError;

  const productLabels = new Map(
    (products ?? []).map(
      (product) =>
        [
          product.id,
          [product.model, product.version].filter(Boolean).join(' / '),
        ] as const,
    ),
  );
  const paths = (savedFiles ?? []).flatMap((file) =>
    file.storage_path ? [file.storage_path] : [],
  );
  let signedUrlByPath = new Map<string, string>();
  if (paths.length > 0) {
    const { data, error } = await supabase.storage
      .from('files')
      .createSignedUrls(paths, 3600);
    if (!error) {
      signedUrlByPath = new Map(
        (data ?? []).flatMap((item) =>
          item.path && item.signedUrl
            ? ([[item.path, item.signedUrl]] as const)
            : [],
        ),
      );
    }
  }

  return (savedFiles ?? []).map((file) => ({
    id: file.id,
    title: file.title,
    category: file.category,
    kind: file.kind,
    product_id: file.product_id,
    product_label: file.product_id
      ? (productLabels.get(file.product_id) ?? null)
      : null,
    storage_path: file.storage_path,
    mime: file.mime,
    size_bytes: file.size_bytes,
    file_name: file.file_name,
    location: readLocation(file.location),
    signed_url: file.storage_path
      ? (signedUrlByPath.get(file.storage_path) ?? null)
      : null,
  }));
}
