import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Tables } from '@zenthor/db';
import {
  groupGalleryMedia,
  type ConversationPickerSendItem,
} from '@/lib/inventory/gallery';
import type { MediaLibrary } from '@/lib/inventory/media';
import { getSignedMediaUrls } from '@/lib/inventory/media-server';
import { getSavedFilesPickerData } from '@/lib/inventory/saved-files-server';
import type { TaskAutomationImageCode } from './tasks';

type ProductDetails = Pick<
  Tables<'products'>,
  'id' | 'brand' | 'model' | 'version'
>;
type ProductVariantDetails = Pick<
  Tables<'product_variants'>,
  'id' | 'product_id' | 'color' | 'color_hex' | 'quantity'
>;

export async function loadTaskAutomationImages(
  supabase: SupabaseClient<Database>,
  code: TaskAutomationImageCode,
): Promise<ConversationPickerSendItem[]> {
  const { data: configuredMedia, error: configuredMediaError } = await supabase
    .from('automation_message_media')
    .select('position, source_media_id, saved_file_id')
    .eq('code', code)
    .order('position');
  if (configuredMediaError) throw configuredMediaError;
  if (!configuredMedia?.length) return [];

  const sourceMediaIds = configuredMedia.flatMap((item) =>
    item.source_media_id ? [item.source_media_id] : [],
  );
  const savedFileIds = configuredMedia.flatMap((item) =>
    item.saved_file_id ? [item.saved_file_id] : [],
  );

  let productMedia: Tables<'product_media'>[] = [];
  if (sourceMediaIds.length > 0) {
    const { data, error } = await supabase
      .from('product_media')
      .select('*')
      .in('id', sourceMediaIds)
      .eq('kind', 'image');
    if (error) throw error;
    productMedia = data ?? [];
  }

  const productIds = [...new Set(productMedia.map((item) => item.product_id))];
  let products: ProductDetails[] = [];
  let variants: ProductVariantDetails[] = [];
  if (productIds.length > 0) {
    const { data, error } = await supabase
      .from('products')
      .select('id, brand, model, version')
      .in('id', productIds);
    if (error) throw error;
    products = data ?? [];

    const variantResult = await supabase
      .from('product_variants')
      .select('id, product_id, color, color_hex, quantity')
      .in('product_id', productIds);
    if (variantResult.error) throw variantResult.error;
    variants = variantResult.data ?? [];
  }

  const [signedMediaUrls, savedFiles] = await Promise.all([
    getSignedMediaUrls(supabase, productMedia),
    savedFileIds.length > 0 ? getSavedFilesPickerData() : Promise.resolve([]),
  ]);
  const library: MediaLibrary = products.map((product) => ({
    ...product,
    variants: variants
      .filter((variant) => variant.product_id === product.id)
      .map(({ id, color, color_hex, quantity }) => ({
        id,
        color,
        color_hex,
        quantity,
      })),
    media: productMedia.flatMap((media) => {
      if (media.product_id !== product.id) return [];
      const signedUrl = signedMediaUrls.get(media.id);
      return signedUrl ? [{ ...media, signedUrl }] : [];
    }),
  }));
  const productImagesById = new Map(
    groupGalleryMedia(library).flatMap((group) =>
      group.items.map((item) => [item.id, item] as const),
    ),
  );
  const savedImagesById = new Map(
    savedFiles
      .filter((file) => file.kind === 'file' && file.mime?.startsWith('image/'))
      .map((file) => [file.id, file] as const),
  );

  const attachments: ConversationPickerSendItem[] = [];
  for (const item of configuredMedia) {
    if (item.source_media_id) {
      const image = productImagesById.get(item.source_media_id);
      if (image) {
        attachments.push({
          ...image,
          caption: '',
          selectionKind: 'photo',
        });
      }
      continue;
    }

    if (!item.saved_file_id) continue;
    const file = savedImagesById.get(item.saved_file_id);
    if (!file) continue;
    attachments.push({
      selectionKind: 'saved_file',
      id: file.id,
      savedFileId: file.id,
      title: file.title,
      category: file.category,
      productId: file.product_id,
      productLabel: file.product_label,
      storagePath: file.storage_path,
      type: 'image',
      mime: file.mime,
      sizeBytes: file.size_bytes,
      fileName: file.file_name,
      signedUrl: file.signed_url,
      location: null,
    });
  }
  return attachments;
}
