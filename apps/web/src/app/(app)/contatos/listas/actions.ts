'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { savedListFiltersSchema } from '@/lib/lists/filters';
import { createClient } from '@/lib/supabase/server';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const listIdSchema = z.string().regex(uuidPattern);
const listNameSchema = z
  .string()
  .trim()
  .min(1, { message: ptBR.contacts.savedListDialog.nameRequired })
  .max(80, { message: ptBR.contacts.savedListDialog.nameTooLong });
const createListSchema = z.object({
  name: listNameSchema,
  shared: z.boolean(),
  filters: savedListFiltersSchema,
});

type ActionResult = { error: string } | { ok: true };
type CreateResult = { error: string } | { id: string };

function actionError(code: string | undefined, fallback: string) {
  return code === '42501' ? ptBR.contacts.errors.permission : fallback;
}

function revalidateSavedLists(id?: string) {
  revalidatePath('/contatos');
  if (id) revalidatePath(`/contatos/listas/${id}`);
}

export async function createSavedListAction(
  input: unknown,
): Promise<CreateResult> {
  const user = await getCurrentUser();
  const parsed = createListSchema.safeParse(input);

  if (!parsed.success) {
    const nameIssue = parsed.error.issues.find(
      (issue) => issue.path[0] === 'name',
    );
    return {
      error: nameIssue?.message ?? ptBR.contacts.savedListDialog.invalidFilters,
    };
  }
  if (parsed.data.shared && !user.permissions.includes('contacts.view_all')) {
    return { error: ptBR.contacts.savedListDialog.sharePermission };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('saved_lists')
    .insert({
      name: parsed.data.name,
      shared: parsed.data.shared,
      filters: parsed.data.filters,
    })
    .select('id')
    .single();

  if (error || !data) {
    return {
      error: actionError(error?.code, ptBR.contacts.savedListDialog.error),
    };
  }

  revalidateSavedLists(data.id);
  return { id: data.id };
}

export async function renameSavedListAction(
  listId: string,
  name: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = listIdSchema.safeParse(listId);
  const parsedName = listNameSchema.safeParse(name);
  if (!id.success || !parsedName.success) {
    return { error: ptBR.contacts.savedListPage.renameError };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('saved_lists')
    .update({ name: parsedName.data })
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: actionError(error?.code, ptBR.contacts.savedListPage.renameError),
    };
  }

  revalidateSavedLists(id.data);
  return { ok: true };
}

export async function setSavedListSharedAction(
  listId: string,
  shared: boolean,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = listIdSchema.safeParse(listId);
  if (!id.success) {
    return { error: ptBR.contacts.savedListPage.shareError };
  }
  if (shared && !user.permissions.includes('contacts.view_all')) {
    return { error: ptBR.contacts.savedListDialog.sharePermission };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('saved_lists')
    .update({ shared })
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: actionError(error?.code, ptBR.contacts.savedListPage.shareError),
    };
  }

  revalidateSavedLists(id.data);
  return { ok: true };
}

export async function updateSavedListFiltersAction(
  listId: string,
  filters: unknown,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = listIdSchema.safeParse(listId);
  const parsedFilters = savedListFiltersSchema.safeParse(filters);
  if (!id.success || !parsedFilters.success) {
    return { error: ptBR.contacts.savedListPage.saveError };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('saved_lists')
    .update({ filters: parsedFilters.data })
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: actionError(error?.code, ptBR.contacts.savedListPage.saveError),
    };
  }

  revalidateSavedLists(id.data);
  return { ok: true };
}

export async function deleteSavedListAction(
  listId: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  const id = listIdSchema.safeParse(listId);
  if (!id.success) {
    return { error: ptBR.contacts.savedListPage.deleteError };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('saved_lists')
    .delete()
    .eq('id', id.data)
    .eq('owner_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: actionError(error?.code, ptBR.contacts.savedListPage.deleteError),
    };
  }

  revalidateSavedLists();
  return { ok: true };
}
