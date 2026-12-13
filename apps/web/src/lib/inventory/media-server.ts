import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Tables } from '@zenthor/db';
import { createClient } from '@/lib/supabase/server';
import type {
  InventoryMedia,
  MediaLibrary,
  MediaLibraryProduct,
} from './media';

export async function getSignedMediaUrls(
  supabase: SupabaseClient<Database>,
  media: readonly Pick<Tables<'product_media'>, 'id' | 'storage_path'>[],
) {
  if (media.length === 0) {
    return new Map<string, string>();
  }

  const { data, error } = await supabase.storage
    .from('inventory')
    .createSignedUrls(
      media.map((item) => item.storage_path),
      3600,
    );

  if (error) {
    throw error;
  }

  const signedUrlsByPath = new Map(
    (data ?? []).flatMap((item) =>
      item.path && item.signedUrl && !item.error
        ? ([[item.path, item.signedUrl]] as const)
        : [],
    ),
  );
  const signedUrlsByMediaId = new Map<string, string>();

  for (const item of media) {
    const signedUrl = signedUrlsByPath.get(item.storage_path);

    if (signedUrl) {
      signedUrlsByMediaId.set(item.id, signedUrl);
    } else {
      console.warn('Unable to sign inventory media URL', {
        mediaId: item.id,
      });
    }
  }

  return signedUrlsByMediaId;
}

export async function getMediaLibrary(): Promise<MediaLibrary> {
  const supabase = await createClient();
  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('id, brand, model, version')
    .eq('active', true)
    .order('position')
    .order('brand')
    .order('model');

  if (productsError) {
    throw productsError;
  }

  const productIds = (products ?? []).map((product) => product.id);

  if (productIds.length === 0) {
    return [];
  }

  const [variantsResult, mediaResult] = await Promise.all([
    supabase
      .from('product_variants')
      .select('id, product_id, color, color_hex, quantity')
      .in('product_id', productIds)
      .order('color'),
    supabase
      .from('product_media')
      .select('*')
      .in('product_id', productIds)
      .order('position'),
  ]);

  if (variantsResult.error) {
    throw variantsResult.error;
  }

  if (mediaResult.error) {
    throw mediaResult.error;
  }

  const variants = variantsResult.data ?? [];
  const media = mediaResult.data ?? [];
  const signedUrls = await getSignedMediaUrls(
    supabase,
    media.map(({ id, storage_path }) => ({ id, storage_path })),
  );

  return (products ?? []).map((product) => {
    const productMedia: InventoryMedia[] = media
      .filter((item) => item.product_id === product.id)
      .flatMap((item) => {
        const signedUrl = signedUrls.get(item.id);

        return signedUrl ? [{ ...item, signedUrl }] : [];
      });
    const productVariants = variants
      .filter((variant) => variant.product_id === product.id)
      .map(({ id, color, color_hex, quantity }) => ({
        id,
        color,
        color_hex,
        quantity,
      })) satisfies MediaLibraryProduct['variants'];
    const productDetails = {
      id: product.id,
      brand: product.brand,
      model: product.model,
      version: product.version,
    } satisfies Pick<Tables<'products'>, 'id' | 'brand' | 'model' | 'version'>;

    return {
      ...productDetails,
      variants: productVariants,
      media: productMedia,
    };
  });
}
