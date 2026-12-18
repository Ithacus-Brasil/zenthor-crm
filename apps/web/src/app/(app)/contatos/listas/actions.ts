'use server';

import { z } from 'zod';
import { formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { preferredTaskConversationId } from '@/lib/tasks/tasks';
import { savedListFiltersSchema } from '@/lib/lists/filters';
import type {
  AssistedSendItem,
  AssistedSendPrepared,
  AssistedSendTemplate,
} from '@/lib/lists/assisted-run';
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
const assistedSendInputSchema = z
  .object({
    listId: listIdSchema,
    contactIds: z.array(listIdSchema).max(500).optional(),
    template: z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('automation'),
        code: z.literal('M10'),
      }),
      z.object({
        kind: z.literal('quick_reply'),
        id: listIdSchema,
      }),
    ]),
  })
  .strict();

type ActionResult = { error: string } | { ok: true };
type CreateResult = { error: string } | { id: string };
type ListContact =
  Database['public']['Functions']['list_contacts']['Returns'][number];
type AssistedConversation = {
  id: string;
  contact_id: string;
  inbox: 'sales' | 'other';
  created_at: string;
};

const assistedSendCap = 500;
const queryBatchSize = 100;

function actionError(code: string | undefined, fallback: string) {
  return code === '42501' ? ptBR.contacts.errors.permission : fallback;
}

function revalidateSavedLists(id?: string) {
  revalidatePath('/contatos');
  if (id) revalidatePath(`/contatos/listas/${id}`);
}

async function loadListContacts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  filters: Database['public']['Tables']['saved_lists']['Row']['filters'],
  requestedIds: string[] | undefined,
): Promise<{ contacts: ListContact[]; error: string | null }> {
  const selectedIds = requestedIds === undefined ? null : new Set(requestedIds);
  const foundSelectedIds = new Set<string>();
  const contacts: ListContact[] = [];
  let offset = 0;

  while (
    contacts.length < assistedSendCap &&
    (selectedIds === null || foundSelectedIds.size < selectedIds.size)
  ) {
    const { data, error } = await supabase
      .rpc('list_contacts', { p_filters: filters })
      .range(offset, offset + assistedSendCap - 1);
    if (error) return { contacts: [], error: error.code ?? 'unknown' };

    const page = data ?? [];
    for (const contact of page) {
      if (selectedIds?.has(contact.id)) foundSelectedIds.add(contact.id);
      if (
        contact.opt_out ||
        (selectedIds !== null && !selectedIds.has(contact.id))
      ) {
        continue;
      }
      contacts.push(contact);
      if (contacts.length >= assistedSendCap) break;
    }

    if (page.length < assistedSendCap) break;
    offset += page.length;
  }

  return { contacts, error: null };
}

async function loadAssistedConversations(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contactIds: string[],
) {
  const conversations: AssistedConversation[] = [];
  for (let start = 0; start < contactIds.length; start += queryBatchSize) {
    const batch = contactIds.slice(start, start + queryBatchSize);
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from('conversations')
        .select('id, contact_id, inbox, created_at')
        .in('contact_id', batch)
        .order('created_at', { ascending: false })
        .range(offset, offset + assistedSendCap - 1);
      if (error) return { conversations: [], error: error.code ?? 'unknown' };

      const page = data ?? [];
      conversations.push(...page);
      if (page.length < assistedSendCap) break;
      offset += page.length;
    }
  }

  return { conversations, error: null };
}

async function loadAssistedProducts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productIds: string[],
) {
  const products: Array<{
    id: string;
    brand: string;
    model: string;
    version: string | null;
  }> = [];
  for (let start = 0; start < productIds.length; start += queryBatchSize) {
    const { data, error } = await supabase
      .from('products')
      .select('id, brand, model, version')
      .in('id', productIds.slice(start, start + queryBatchSize));
    if (error) return { products: [], error: error.code ?? 'unknown' };
    products.push(...(data ?? []));
  }

  return { products, error: null };
}

async function loadAssistedTemplate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  template: AssistedSendTemplate,
) {
  if (template.kind === 'automation') {
    const { data, error } = await supabase
      .from('automation_messages')
      .select('template')
      .eq('code', template.code)
      .maybeSingle();
    return { body: data?.template ?? null, error: error?.code ?? null };
  }

  const { data, error } = await supabase
    .from('quick_replies')
    .select('body')
    .eq('id', template.id)
    .eq('kind', 'quick_reply')
    .eq('active', true)
    .maybeSingle();
  return { body: data?.body ?? null, error: error?.code ?? null };
}

export async function prepareAssistedSendAction(
  input: unknown,
): Promise<AssistedSendPrepared | { error: string }> {
  await getCurrentUser();
  const parsed = assistedSendInputSchema.safeParse(input);
  if (!parsed.success) {
    return { error: ptBR.contacts.assistedSend.prepareError };
  }

  const supabase = await createClient();
  const { data: list, error: listError } = await supabase
    .from('saved_lists')
    .select('id, name, filters')
    .eq('id', parsed.data.listId)
    .maybeSingle();
  if (listError || !list) {
    return {
      error: actionError(
        listError?.code,
        ptBR.contacts.assistedSend.listUnavailable,
      ),
    };
  }

  const filters = savedListFiltersSchema.safeParse(list.filters);
  if (!filters.success) {
    return { error: ptBR.contacts.assistedSend.prepareError };
  }

  const [template, loadedContacts] = await Promise.all([
    loadAssistedTemplate(supabase, parsed.data.template),
    loadListContacts(supabase, filters.data, parsed.data.contactIds),
  ]);
  if (template.error) {
    return { error: ptBR.contacts.assistedSend.prepareError };
  }
  if (!template.body) {
    return { error: ptBR.contacts.assistedSend.templateUnavailable };
  }
  if (loadedContacts.error) {
    return {
      error: actionError(
        loadedContacts.error,
        ptBR.contacts.assistedSend.prepareError,
      ),
    };
  }

  const contacts = loadedContacts.contacts;
  const skippedDemo = contacts.filter(({ is_demo }) => is_demo).length;
  const eligibleContacts = contacts.filter(({ is_demo }) => !is_demo);
  const contactIds = eligibleContacts.map(({ id }) => id);
  if (contactIds.length === 0) {
    return {
      listName: list.name,
      templateBody: template.body,
      items: [],
      skippedNoConversation: 0,
      skippedDemo,
    };
  }

  const productIds = Array.from(
    new Set(
      eligibleContacts.flatMap((contact) =>
        contact.model_interest_id ? [contact.model_interest_id] : [],
      ),
    ),
  );
  const [conversationResult, productResult] = await Promise.all([
    loadAssistedConversations(supabase, contactIds),
    loadAssistedProducts(supabase, productIds),
  ]);
  const dataError = conversationResult.error ?? productResult.error;
  if (dataError) {
    return {
      error: actionError(dataError, ptBR.contacts.assistedSend.prepareError),
    };
  }

  const conversationsByContact = new Map<
    string,
    Array<Pick<AssistedConversation, 'id' | 'inbox'>>
  >();
  for (const conversation of conversationResult.conversations) {
    const choices = conversationsByContact.get(conversation.contact_id) ?? [];
    choices.push(conversation);
    conversationsByContact.set(conversation.contact_id, choices);
  }
  const productsById = new Map(
    productResult.products.map((product) => [product.id, product]),
  );
  const items: AssistedSendItem[] = [];
  let skippedNoConversation = 0;

  for (const contact of eligibleContacts) {
    const conversationId = preferredTaskConversationId(
      conversationsByContact.get(contact.id) ?? [],
    );
    if (!conversationId) {
      skippedNoConversation += 1;
      continue;
    }

    const product = contact.model_interest_id
      ? productsById.get(contact.model_interest_id)
      : null;
    items.push({
      contactId: contact.id,
      conversationId,
      name:
        contact.name?.trim() ||
        (contact.phone_e164
          ? formatPhoneBR(contact.phone_e164)
          : ptBR.contacts.unknown),
      model: product
        ? [product.brand, product.model, product.version]
            .filter(Boolean)
            .join(' ')
        : null,
    });
  }

  return {
    listName: list.name,
    templateBody: template.body,
    items,
    skippedNoConversation,
    skippedDemo,
  };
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
