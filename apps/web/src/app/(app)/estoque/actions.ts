'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/current-user';
import type { FormActionState } from '@/lib/forms';
import {
  inventoryRecordIdSchema,
  loadedQuantitySchema,
  PRODUCT_SPEC_FIELDS_MARKER,
  productSchema,
  productPriceSchema,
  productUpdateSchema,
  type ProductInput,
  type ProductUpdateInput,
  variantSchema,
} from '@/lib/inventory/schemas';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

const productSpecFields = [
  'max_load_kg',
  'ip_rating',
  'has_bluetooth',
  'accepts_financing',
  'features',
] as const;
type ProductSpecField = (typeof productSpecFields)[number];
const productSpecFieldSet = new Set<string>(productSpecFields);

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? ptBR.inventory.productSaveError;
}

function productFormValues(formData: FormData) {
  const values: Record<string, unknown> = Object.fromEntries(formData);
  const includeProductSpecs = values[PRODUCT_SPEC_FIELDS_MARKER] === '1';
  delete values[PRODUCT_SPEC_FIELDS_MARKER];

  if (!includeProductSpecs) {
    for (const field of productSpecFields) {
      delete values[field];
    }
  }

  return { values, includeProductSpecs };
}

function omitProductSpecFields<T extends ProductInput | ProductUpdateInput>(
  fields: T,
): Omit<T, ProductSpecField> {
  return Object.fromEntries(
    Object.entries(fields).filter(([field]) => !productSpecFieldSet.has(field)),
  ) as Omit<T, ProductSpecField>;
}

async function checkInventoryPermission() {
  const user = await getCurrentUser();

  if (!user.permissions.includes('inventory.edit')) {
    return { user, error: ptBR.inventory.noInventoryPermission };
  }

  return { user, error: null };
}

function parseRecordId(value: string) {
  const result = inventoryRecordIdSchema.safeParse(value);

  return result.success ? result.data : null;
}

export async function createProductAction(
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const { user, error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const { values, includeProductSpecs } = productFormValues(formData);
  const result = productSchema.safeParse(values);

  if (!result.success) {
    const rawPrice = formData.get('price');
    const requiresPrice =
      user.permissions.includes('prices.edit') &&
      (typeof rawPrice !== 'string' || rawPrice.trim() === '');

    return {
      error: firstIssue(result.error),
      fieldErrors: {
        ...result.error.flatten().fieldErrors,
        ...(requiresPrice
          ? { price: [ptBR.inventory.validation.priceRequired] }
          : {}),
      },
    };
  }

  if (user.permissions.includes('prices.edit') && result.data.price === null) {
    return {
      error: ptBR.inventory.validation.priceRequired,
      fieldErrors: {
        price: [ptBR.inventory.validation.priceRequired],
      },
    };
  }

  const supabase = await createClient();
  const { data: lastProduct, error: positionError } = await supabase
    .from('products')
    .select('position')
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (positionError) {
    return { error: ptBR.inventory.productCreateError };
  }

  const productFields = includeProductSpecs
    ? result.data
    : omitProductSpecFields(result.data);
  const { price, ...fields } = productFields;
  const { data: product, error } = await supabase
    .from('products')
    .insert({
      ...fields,
      position: (lastProduct?.position ?? 0) + 1,
      ...(user.permissions.includes('prices.edit') ? { price } : {}),
    })
    .select('id')
    .single();

  if (error || !product) {
    return {
      error:
        error?.code === '23505'
          ? ptBR.inventory.duplicateModel
          : ptBR.inventory.productCreateError,
    };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${product.id}`);
  redirect(`/estoque/${product.id}?aviso=criado`);
}

export async function updateProductAction(
  productId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const { error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const id = parseRecordId(productId);
  const { values, includeProductSpecs } = productFormValues(formData);
  const result = productUpdateSchema.safeParse(values);

  if (!id) {
    return { error: ptBR.inventory.productSaveError };
  }

  if (!result.success) {
    return {
      error: firstIssue(result.error),
      fieldErrors: result.error.flatten().fieldErrors,
    };
  }

  const productFields = includeProductSpecs
    ? result.data
    : omitProductSpecFields(result.data);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .update(productFields)
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error:
        error?.code === '23505'
          ? ptBR.inventory.duplicateModel
          : ptBR.inventory.productSaveError,
    };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${id}`);
  return { ok: true };
}

export async function updateProductPriceAction(
  productId: string,
  formData: FormData,
): Promise<FormActionState> {
  const user = await getCurrentUser();

  if (!user.permissions.includes('prices.edit')) {
    return { error: ptBR.inventory.noPricePermission };
  }

  const id = parseRecordId(productId);
  const result = productPriceSchema.safeParse(Object.fromEntries(formData));

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.inventory.productSaveError
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .update({ price: result.data.price })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: ptBR.inventory.productSaveError };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${id}`);
  return { ok: true };
}

export async function adjustVariantQuantityAction(
  productId: string,
  variantId: string,
  loadedQuantity: number,
  delta: number,
): Promise<FormActionState> {
  const { error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const product = parseRecordId(productId);
  const variant = parseRecordId(variantId);
  const loaded = loadedQuantitySchema.safeParse(String(loadedQuantity));

  if (
    !product ||
    !variant ||
    !loaded.success ||
    (delta !== -1 && delta !== 1) ||
    loaded.data + delta < 0
  ) {
    return { error: ptBR.inventory.colors.error };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('product_variants')
    .update({ quantity: loaded.data + delta })
    .eq('id', variant)
    .eq('product_id', product)
    .eq('quantity', loaded.data)
    .select('id')
    .maybeSingle();

  if (!data && !error) {
    return { error: ptBR.inventory.colors.staleStockError };
  }

  if (error || !data) {
    return { error: ptBR.inventory.colors.error };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${product}`);
  return { ok: true };
}

export async function addVariantAction(
  productId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const { error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const id = parseRecordId(productId);
  const result = variantSchema.safeParse(Object.fromEntries(formData));

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.inventory.colors.error
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('product_variants')
    .insert({ ...result.data, product_id: id });

  if (error) {
    return {
      error:
        error.code === '23505'
          ? ptBR.inventory.colors.duplicate
          : ptBR.inventory.colors.error,
    };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${id}`);
  return { ok: true };
}

export async function updateVariantAction(
  productId: string,
  variantId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const { error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const product = parseRecordId(productId);
  const variant = parseRecordId(variantId);
  const loadedQuantity = loadedQuantitySchema.safeParse(
    formData.get('loaded_quantity'),
  );
  const result = variantSchema.safeParse(Object.fromEntries(formData));

  if (!product || !variant || !result.success || !loadedQuantity.success) {
    return {
      error: !result.success
        ? firstIssue(result.error)
        : !loadedQuantity.success
          ? firstIssue(loadedQuantity.error)
          : ptBR.inventory.colors.error,
    };
  }

  const quantityChanged = result.data.quantity !== loadedQuantity.data;
  const { quantity, ...fields } = result.data;
  const updateFields = quantityChanged ? { ...fields, quantity } : fields;
  const supabase = await createClient();
  const updateQuery = supabase
    .from('product_variants')
    .update(updateFields)
    .eq('id', variant)
    .eq('product_id', product);
  const conditionalUpdate = quantityChanged
    ? updateQuery.eq('quantity', loadedQuantity.data)
    : updateQuery;
  const { data, error } = await conditionalUpdate.select('id').maybeSingle();

  if (!data && quantityChanged && !error) {
    return { error: ptBR.inventory.colors.staleStockError };
  }

  if (error || !data) {
    return {
      error:
        error?.code === '23505'
          ? ptBR.inventory.colors.duplicate
          : ptBR.inventory.colors.error,
    };
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${product}`);
  return { ok: true };
}

export async function deleteVariantAction(
  productId: string,
  variantId: string,
  _previousState: FormActionState,
  _formData: FormData,
): Promise<FormActionState> {
  void _previousState;
  void _formData;

  const { error: permissionError } = await checkInventoryPermission();

  if (permissionError) {
    return { error: permissionError };
  }

  const product = parseRecordId(productId);
  const variant = parseRecordId(variantId);

  if (!product || !variant) {
    return { error: ptBR.inventory.colors.deleteError };
  }

  const supabase = await createClient();
  const { data: currentVariant, error: queryError } = await supabase
    .from('product_variants')
    .select('quantity')
    .eq('id', variant)
    .eq('product_id', product)
    .maybeSingle();

  if (queryError || !currentVariant) {
    return { error: ptBR.inventory.colors.deleteError };
  }

  if (currentVariant.quantity !== 0) {
    return { error: ptBR.inventory.colors.deleteRequiresZero };
  }

  const { data: mediaRows, error: mediaError } = await supabase
    .from('product_media')
    .select('storage_path')
    .eq('product_id', product)
    .eq('variant_id', variant);

  if (mediaError) {
    return { error: ptBR.inventory.colors.deleteError };
  }

  const { data, error } = await supabase
    .from('product_variants')
    .delete()
    .eq('id', variant)
    .eq('product_id', product)
    .eq('quantity', 0)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    if (error?.code === '23503') {
      return { error: ptBR.inventory.colors.salesPreventDelete };
    }

    return { error: ptBR.inventory.colors.deleteRequiresZero };
  }

  const storagePaths = (mediaRows ?? []).map((media) => media.storage_path);

  if (storagePaths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from('inventory')
      .remove(storagePaths);

    if (storageError) {
      console.error('Failed to remove inventory media for deleted variant', {
        variantId: variant,
        error: storageError,
      });
    }
  }

  revalidatePath('/estoque');
  revalidatePath(`/estoque/${product}`);
  return { ok: true };
}
