'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  SAVED_FILE_MAX_BYTES,
  isAllowedSavedFileMime,
  isSavedFileCategory,
  isValidStoredSavedFile,
  savedFileExtension,
} from '@/lib/inventory/saved-files';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';
import { getSavedFilesPickerData } from '@/lib/inventory/saved-files-server';

type SavedFileActionResult = { ok: true } | { ok: false; error: string };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTitle(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= 120
  );
}

async function canManageSavedFiles() {
  const user = await getCurrentUser();
  return user.permissions.includes('inventory.edit');
}

function revalidateSavedFiles() {
  revalidatePath('/estoque');
  revalidatePath('/estoque/arquivos');
  revalidatePath('/conversas');
}

export async function registerSavedFileAction(
  input: unknown,
): Promise<SavedFileActionResult> {
  if (!(await canManageSavedFiles())) {
    return { ok: false, error: ptBR.inventory.savedFiles.permissionError };
  }
  if (!isRecord(input)) {
    return { ok: false, error: ptBR.inventory.savedFiles.saveError };
  }

  const {
    id,
    title,
    category,
    productId,
    aiCanSend,
    fileName,
    mime,
    sizeBytes,
    storagePath,
  } = input;
  const normalizedMime = typeof mime === 'string' ? mime.toLowerCase() : '';
  const extension =
    typeof fileName === 'string'
      ? savedFileExtension(normalizedMime, fileName)
      : null;
  if (
    typeof id !== 'string' ||
    !uuidPattern.test(id) ||
    !validTitle(title) ||
    typeof category !== 'string' ||
    !isSavedFileCategory(category) ||
    category === 'location' ||
    (productId !== null &&
      productId !== undefined &&
      productId !== '' &&
      (typeof productId !== 'string' || !uuidPattern.test(productId))) ||
    typeof aiCanSend !== 'boolean' ||
    typeof fileName !== 'string' ||
    fileName.trim().length === 0 ||
    !isAllowedSavedFileMime(normalizedMime) ||
    typeof sizeBytes !== 'number' ||
    !Number.isFinite(sizeBytes) ||
    sizeBytes < 0 ||
    sizeBytes > SAVED_FILE_MAX_BYTES ||
    typeof storagePath !== 'string' ||
    !extension ||
    storagePath !== `${id}.${extension}`
  ) {
    return { ok: false, error: ptBR.inventory.savedFiles.saveError };
  }

  const supabase = await createClient();
  const storage = supabase.storage.from('files');
  const { data: storedObject, error: infoError } =
    await storage.info(storagePath);
  if (
    infoError ||
    !isValidStoredSavedFile(storedObject, normalizedMime, sizeBytes)
  ) {
    await storage.remove([storagePath]);
    return { ok: false, error: ptBR.inventory.savedFiles.uploadError };
  }

  const { error } = await supabase.from('saved_files').insert({
    id,
    title: title.trim(),
    category,
    kind: 'file',
    product_id:
      typeof productId === 'string' && productId.length > 0 ? productId : null,
    storage_path: storagePath,
    mime: normalizedMime,
    size_bytes: sizeBytes,
    file_name: fileName,
    ai_can_send: aiCanSend,
  });
  if (error) {
    await storage.remove([storagePath]);
    return { ok: false, error: ptBR.inventory.savedFiles.saveError };
  }

  revalidateSavedFiles();
  return { ok: true };
}

export async function createSavedLocationAction(
  input: unknown,
): Promise<SavedFileActionResult> {
  if (!(await canManageSavedFiles())) {
    return { ok: false, error: ptBR.inventory.savedFiles.permissionError };
  }
  if (!isRecord(input)) {
    return { ok: false, error: ptBR.inventory.savedFiles.saveError };
  }

  const { title, name, address, latitude, longitude } = input;
  const lat = typeof latitude === 'number' ? latitude : Number(latitude);
  const lng = typeof longitude === 'number' ? longitude : Number(longitude);
  if (
    !validTitle(title) ||
    (typeof latitude === 'string' && latitude.trim() === '') ||
    (typeof longitude === 'string' && longitude.trim() === '') ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return {
      ok: false,
      error: ptBR.inventory.savedFiles.locationCoordinatesError,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('saved_files').insert({
    title: title.trim(),
    category: 'location',
    kind: 'location',
    location: {
      latitude: lat,
      longitude: lng,
      ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}),
      ...(typeof address === 'string' && address.trim()
        ? { address: address.trim() }
        : {}),
    },
  });
  if (error) {
    return { ok: false, error: ptBR.inventory.savedFiles.saveError };
  }

  revalidateSavedFiles();
  return { ok: true };
}

export async function updateSavedFileAction(
  input: unknown,
): Promise<SavedFileActionResult> {
  if (!(await canManageSavedFiles())) {
    return { ok: false, error: ptBR.inventory.savedFiles.permissionError };
  }
  if (!isRecord(input)) {
    return { ok: false, error: ptBR.inventory.savedFiles.updateError };
  }

  const { id, title, category, productId, aiCanSend } = input;
  if (
    typeof id !== 'string' ||
    !uuidPattern.test(id) ||
    !validTitle(title) ||
    typeof category !== 'string' ||
    !isSavedFileCategory(category) ||
    typeof aiCanSend !== 'boolean' ||
    (productId !== null &&
      productId !== undefined &&
      productId !== '' &&
      (typeof productId !== 'string' || !uuidPattern.test(productId)))
  ) {
    return { ok: false, error: ptBR.inventory.savedFiles.updateError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('saved_files')
    .update({
      title: title.trim(),
      category,
      product_id:
        typeof productId === 'string' && productId.length > 0
          ? productId
          : null,
      ai_can_send: aiCanSend,
    })
    .eq('id', id);
  if (error) {
    return { ok: false, error: ptBR.inventory.savedFiles.updateError };
  }

  revalidateSavedFiles();
  return { ok: true };
}

export async function setSavedFileAiCanSendAction(
  input: unknown,
): Promise<SavedFileActionResult> {
  if (!(await canManageSavedFiles())) {
    return { ok: false, error: ptBR.inventory.savedFiles.permissionError };
  }
  if (
    !isRecord(input) ||
    typeof input.id !== 'string' ||
    !uuidPattern.test(input.id) ||
    typeof input.aiCanSend !== 'boolean'
  ) {
    return { ok: false, error: ptBR.inventory.savedFiles.updateError };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('saved_files')
    .update({ ai_can_send: input.aiCanSend })
    .eq('id', input.id);
  if (error) {
    return { ok: false, error: ptBR.inventory.savedFiles.updateError };
  }

  revalidateSavedFiles();
  return { ok: true };
}

export async function deleteSavedFileAction(
  fileId: string,
): Promise<SavedFileActionResult> {
  if (!(await canManageSavedFiles())) {
    return { ok: false, error: ptBR.inventory.savedFiles.permissionError };
  }
  if (!uuidPattern.test(fileId)) {
    return { ok: false, error: ptBR.inventory.savedFiles.deleteError };
  }

  const supabase = await createClient();
  const { data: file, error } = await supabase
    .from('saved_files')
    .delete()
    .eq('id', fileId)
    .select('storage_path')
    .maybeSingle();
  if (error || !file) {
    return { ok: false, error: ptBR.inventory.savedFiles.deleteError };
  }

  if (file.storage_path) {
    const { error: storageError } = await supabase.storage
      .from('files')
      .remove([file.storage_path]);
    if (storageError) {
      console.warn('Unable to remove saved file storage object', {
        savedFileId: fileId,
      });
    }
  }

  revalidateSavedFiles();
  return { ok: true };
}

export async function createSavedFileDownloadUrlAction(
  fileId: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  await getCurrentUser();
  if (!uuidPattern.test(fileId)) {
    return { ok: false, error: ptBR.inventory.savedFiles.downloadError };
  }

  const supabase = await createClient();
  const { data: file, error } = await supabase
    .from('saved_files')
    .select('kind, storage_path, file_name')
    .eq('id', fileId)
    .maybeSingle();
  if (error || !file || file.kind !== 'file' || !file.storage_path) {
    return { ok: false, error: ptBR.inventory.savedFiles.downloadError };
  }

  const downloadName =
    file.file_name?.trim() || file.storage_path.split('/').at(-1) || 'arquivo';
  const { data, error: signError } = await supabase.storage
    .from('files')
    .createSignedUrl(file.storage_path, 3600, { download: downloadName });
  if (signError || !data?.signedUrl) {
    return { ok: false, error: ptBR.inventory.savedFiles.downloadError };
  }

  return { ok: true, url: data.signedUrl };
}

export async function loadConversationSavedFilesAction() {
  await getCurrentUser();
  return getSavedFilesPickerData();
}
