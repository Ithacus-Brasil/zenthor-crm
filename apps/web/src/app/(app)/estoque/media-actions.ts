'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  inventoryRecordIdSchema,
  reorderMediaSchema,
} from '@/lib/inventory/schemas';
import {
  isAllowedMediaMime,
  isValidStoredMediaObject,
  mediaKindFromMime,
  reorderPositions,
} from '@/lib/inventory/media';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type RegisterProductMediaInput = {
  productId: string;
  variantId: string | null;
  storagePath: string;
  mime: string;
};

type MediaActionResult = { ok: true } | { ok: false; error: string };
type MediaMoveDirection = 'left' | 'right';

async function canEditInventory() {
  const user = await getCurrentUser();

  return user.permissions.includes('inventory.edit');
}

function parseRecordId(value: string) {
  const result = inventoryRecordIdSchema.safeParse(value);

  return result.success ? result.data : null;
}

function revalidateInventory(productId: string) {
  revalidatePath('/estoque');
  revalidatePath(`/estoque/${productId}`);
}

export async function registerProductMediaAction(
  input: RegisterProductMediaInput,
): Promise<MediaActionResult> {
  if (!(await canEditInventory())) {
    return { ok: false, error: ptBR.inventory.noInventoryPermission };
  }

  if (
    !input ||
    typeof input !== 'object' ||
    typeof input.productId !== 'string' ||
    (input.variantId !== null && typeof input.variantId !== 'string') ||
    typeof input.storagePath !== 'string' ||
    typeof input.mime !== 'string'
  ) {
    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  const productId = parseRecordId(input.productId);
  const variantId =
    input.variantId === null ? null : parseRecordId(input.variantId);
  const storagePrefix = `products/${input.productId}/`;

  if (
    !productId ||
    (input.variantId !== null && !variantId) ||
    !isAllowedMediaMime(input.mime) ||
    !input.storagePath.startsWith(storagePrefix)
  ) {
    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  const storageFileName = input.storagePath.slice(storagePrefix.length);

  if (
    !storageFileName ||
    storageFileName.includes('/') ||
    storageFileName.includes('\\') ||
    storageFileName.includes('..')
  ) {
    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  const supabase = await createClient();
  const storage = supabase.storage.from('inventory');
  const { data: storedObject, error: infoError } = await storage.info(
    input.storagePath,
  );

  if (infoError || !isValidStoredMediaObject(storedObject, input.mime)) {
    const { error: cleanupError } = await storage.remove([input.storagePath]);

    if (cleanupError) {
      console.error('Failed to remove invalid inventory media object', {
        storagePath: input.storagePath,
        error: cleanupError,
      });
    }

    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  const positionQuery = supabase
    .from('product_media')
    .select('position')
    .eq('product_id', productId);
  const groupQuery =
    variantId === null
      ? positionQuery.is('variant_id', null)
      : positionQuery.eq('variant_id', variantId);
  const { data: lastMedia, error: positionError } = await groupQuery
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (positionError) {
    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  const { error } = await supabase.from('product_media').insert({
    product_id: productId,
    variant_id: variantId,
    storage_path: input.storagePath,
    mime: input.mime.toLowerCase(),
    kind: mediaKindFromMime(input.mime),
    position: (lastMedia?.position ?? -1) + 1,
  });

  if (error) {
    return { ok: false, error: ptBR.inventory.media.registerError };
  }

  revalidateInventory(productId);
  return { ok: true };
}

export async function deleteProductMediaAction(
  mediaId: string,
): Promise<MediaActionResult> {
  if (!(await canEditInventory())) {
    return { ok: false, error: ptBR.inventory.noInventoryPermission };
  }

  const id = parseRecordId(mediaId);

  if (!id) {
    return { ok: false, error: ptBR.inventory.media.deleteError };
  }

  const supabase = await createClient();
  const { data: media, error } = await supabase
    .from('product_media')
    .delete()
    .eq('id', id)
    .select('product_id, storage_path')
    .maybeSingle();

  if (error || !media) {
    return { ok: false, error: ptBR.inventory.media.deleteError };
  }

  const { error: storageError } = await supabase.storage
    .from('inventory')
    .remove([media.storage_path]);

  if (storageError) {
    console.error('Failed to remove inventory media object', {
      storagePath: media.storage_path,
      error: storageError,
    });
  }

  revalidateInventory(media.product_id);
  return { ok: true };
}

export async function moveProductMediaAction(
  mediaId: string,
  direction: MediaMoveDirection,
): Promise<MediaActionResult> {
  if (!(await canEditInventory())) {
    return { ok: false, error: ptBR.inventory.noInventoryPermission };
  }

  const id = parseRecordId(mediaId);

  if (!id || !['left', 'right'].includes(direction)) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  const supabase = await createClient();
  const { data: current, error: currentError } = await supabase
    .from('product_media')
    .select('id, product_id, variant_id, position')
    .eq('id', id)
    .maybeSingle();

  if (currentError || !current) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  const groupQuery = supabase
    .from('product_media')
    .select('id, position, created_at')
    .eq('product_id', current.product_id);
  const siblingQuery =
    current.variant_id === null
      ? groupQuery.is('variant_id', null)
      : groupQuery.eq('variant_id', current.variant_id);
  const { data: siblings, error: siblingsError } = await siblingQuery
    .order('position')
    .order('created_at')
    .order('id');

  if (siblingsError || !siblings) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  if (!siblings.some((item) => item.id === current.id)) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  const positionUpdates = reorderPositions(siblings, current.id, direction);

  for (const update of positionUpdates) {
    const { error: updateError } = await supabase
      .from('product_media')
      .update({ position: update.position })
      .eq('id', update.id);

    if (updateError) {
      return { ok: false, error: ptBR.inventory.media.moveError };
    }
  }

  if (positionUpdates.length > 0) {
    revalidateInventory(current.product_id);
  }

  return { ok: true };
}

export async function reorderProductMediaAction(
  input: unknown,
): Promise<MediaActionResult> {
  if (!(await canEditInventory())) {
    return { ok: false, error: ptBR.inventory.noInventoryPermission };
  }

  const result = reorderMediaSchema.safeParse(input);

  if (!result.success) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('reorder_product_media', {
    p_product_id: result.data.productId,
    p_variant_id: result.data.variantId as string,
    p_media_ids: result.data.mediaIds,
  });

  if (error) {
    return { ok: false, error: ptBR.inventory.media.moveError };
  }

  revalidateInventory(result.data.productId);
  return { ok: true };
}
