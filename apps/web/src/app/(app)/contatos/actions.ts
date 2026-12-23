'use server';

import type { Database } from '@zenthor/db';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormActionState } from '@/lib/forms';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  contactAssigneeSchema,
  contactEditSchema,
  contactModelInterestSchema,
  contactNoteSchema,
  contactOriginalSchema,
  contactRecordIdSchema,
  contactStageSchema,
  contactTagSchema,
  createContactSchema,
} from '@/lib/contacts/schemas';
import { diffContactUpdates } from '@/lib/contacts/diff';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

const anonymizeContactSchema = z.object({
  contactId: z.string().uuid(),
  confirmation: z.string(),
});

const deleteContactSchema = z.object({
  contactId: z.string().uuid(),
  confirmation: z.string(),
});

const contactImportRowSchema = z.object({
  row: z.number().int().min(2),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  name: z.string().optional(),
  stage: z.string().optional(),
  seller: z.string().optional(),
  source: z.string().optional(),
  city: z.string().optional(),
  model: z.string().optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()),
});

const contactImportRowsSchema = z
  .array(contactImportRowSchema)
  .min(1)
  .max(10000);

const contactImportResultSchema = z.object({
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  errors: z.array(
    z.object({
      row: z.number().int(),
      field: z.string(),
      message: z.string(),
    }),
  ),
});

type ContactImportError = {
  row: number;
  field: string;
  message: string;
};

type ContactImportActionResult = {
  created: number;
  updated: number;
  errors: ContactImportError[];
  error?: string;
};

type SupabaseError = { code?: string } | null;

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? ptBR.contacts.errors.save;
}

function errorMessage(error: SupabaseError, fallback: string) {
  if (error?.code === '42501') {
    return ptBR.contacts.errors.permission;
  }

  return fallback;
}

function contactMutationError(error: SupabaseError, fallback: string) {
  if (error?.code === '23505') {
    return ptBR.contacts.errors.duplicatePhone;
  }

  return errorMessage(error, fallback);
}

function contactStageMutationError(error: SupabaseError) {
  if (error?.code === '22023') {
    return ptBR.contacts.errors.stageTerminal;
  }
  if (error?.code === '42501') {
    return ptBR.contacts.errors.stageSaleRevert;
  }

  return errorMessage(error, ptBR.contacts.errors.stage);
}

function parseContactId(value: string) {
  const result = contactRecordIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

function contactFormValues(formData: FormData) {
  return {
    ...Object.fromEntries(formData.entries()),
    opt_out: formData.has('opt_out'),
    tags: formData.getAll('tags'),
  };
}

function revalidateContact(contactId: string) {
  revalidatePath('/contatos');
  revalidatePath(`/contatos/${contactId}`);
}

export async function createContactAction(
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const user = await getCurrentUser();
  const result = createContactSchema.safeParse(contactFormValues(formData));

  if (!result.success) {
    return {
      error: firstIssue(result.error),
      fieldErrors: result.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const {
    assignee_id: assigneeId,
    stage_id: stageId,
    tags,
    phone,
    ...fields
  } = result.data;
  const canReassign = user.permissions.includes('contacts.reassign');
  const assigneeFields: Database['public']['Tables']['contacts']['Insert'] =
    canReassign
      ? assigneeId === 'none'
        ? { assignee_kind: 'none', assignee_user_id: null }
        : { assignee_kind: 'user', assignee_user_id: assigneeId }
      : {};
  const { data: contact, error } = await supabase
    .from('contacts')
    .insert({
      ...fields,
      phone_e164: phone,
      stage_id: stageId,
      ...assigneeFields,
    })
    .select('id')
    .single();

  if (error || !contact) {
    return {
      error: contactMutationError(error, ptBR.contacts.errors.create),
    };
  }

  if (tags.length > 0) {
    const { error: tagError } = await supabase.from('contact_tags').insert(
      tags.map((tag_id) => ({
        contact_id: contact.id,
        tag_id,
      })),
    );

    if (tagError) {
      console.error(
        '[contacts] Failed to add tags after creating a contact:',
        tagError.message,
      );
      revalidateContact(contact.id);
      redirect(`/contatos/${contact.id}?aviso=etiquetas`);
    }
  }

  revalidateContact(contact.id);
  redirect(`/contatos/${contact.id}?aviso=criado`);
}

export async function updateContactAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);

  if (!id) {
    return { error: ptBR.contacts.errors.save };
  }

  const originalValue = formData.get('original');
  let original: ReturnType<typeof contactOriginalSchema.safeParse> | undefined;

  if (typeof originalValue === 'string') {
    try {
      original = contactOriginalSchema.safeParse(JSON.parse(originalValue));
    } catch {
      original = undefined;
    }
  }

  const submittedPhone = formData.get('phone');
  if (
    original?.success &&
    original.data.phone_e164 &&
    (submittedPhone === null ||
      (typeof submittedPhone === 'string' && !submittedPhone.trim()))
  ) {
    const message = ptBR.contacts.validation.phoneCannotBeRemoved;
    return { error: message, fieldErrors: { phone: [message] } };
  }

  const result = contactEditSchema.safeParse(contactFormValues(formData));

  if (!result.success) {
    return {
      error: firstIssue(result.error),
      fieldErrors: result.error.flatten().fieldErrors,
    };
  }

  if (!original?.success) {
    return {
      error: ptBR.contacts.errors.invalidOriginal,
    };
  }

  const updates = diffContactUpdates(original.data, result.data);

  if (Object.keys(updates).length === 0) {
    return { ok: true };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('contacts')
    .update(updates)
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: contactMutationError(error, ptBR.contacts.errors.save),
    };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function updateContactStageAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  const result = contactStageSchema.safeParse({
    stage_id: formData.get('stage_id') ?? '',
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.stage
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { data: contact } = await supabase
    .from('contacts')
    .select('stage_id')
    .eq('id', id)
    .maybeSingle();

  if (contact?.stage_id === result.data.stage_id) {
    revalidateContact(id);
    return { ok: true };
  }

  const { error } = await supabase.rpc('move_contact_stage', {
    p_contact_id: id,
    p_stage_id: result.data.stage_id as string,
  });

  if (error) {
    return { error: contactStageMutationError(error) };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function updateContactModelInterestAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  const result = contactModelInterestSchema.safeParse({
    model_interest_id: formData.get('model_interest_id') ?? '',
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.save
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  if (result.data.model_interest_id) {
    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id')
      .eq('id', result.data.model_interest_id)
      .eq('active', true)
      .maybeSingle();
    if (productError || !product) {
      return { error: ptBR.contacts.errors.invalidOptions };
    }
  }
  const { data, error } = await supabase
    .from('contacts')
    .update({ model_interest_id: result.data.model_interest_id })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: errorMessage(error, ptBR.contacts.errors.save) };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function updateContactAutomationsPausedAction(
  contactId: string,
  paused: boolean,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  if (!id || typeof paused !== 'boolean') {
    return { error: ptBR.contacts.errors.save };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('contacts')
    .update({ automations_paused: paused })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: errorMessage(error, ptBR.contacts.errors.notFound) };
  }

  revalidateContact(id);
  revalidatePath('/conversas');
  return { ok: true };
}

export async function anonymizeContactAction(
  contactId: string,
  confirmation: string,
): Promise<FormActionState> {
  const result = anonymizeContactSchema.safeParse({ contactId, confirmation });
  if (!result.success) {
    return { error: ptBR.contacts.anonymize.confirmationError };
  }
  if (result.data.confirmation.trim().toUpperCase() !== 'ANONIMIZAR') {
    return { error: ptBR.contacts.anonymize.confirmationError };
  }

  const user = await getCurrentUser();
  if (!user.permissions.includes('contacts.anonymize')) {
    return { error: ptBR.contacts.errors.permission };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('anonymize_contact', {
    p_contact_id: result.data.contactId,
  });
  if (error) {
    return {
      error: errorMessage(error, ptBR.contacts.anonymize.error),
    };
  }

  revalidatePath('/contatos');
  revalidatePath(`/contatos/${result.data.contactId}`);
  revalidatePath('/conversas');
  revalidatePath('/pipeline');
  return { ok: true };
}

export async function deleteContactAction(
  contactId: string,
  confirmation: string,
): Promise<FormActionState> {
  const result = deleteContactSchema.safeParse({ contactId, confirmation });
  if (
    !result.success ||
    result.data.confirmation.trim().toUpperCase() !== 'APAGAR'
  ) {
    return { error: ptBR.contacts.delete.confirmationError };
  }

  const user = await getCurrentUser();
  if (!user.permissions.includes('contacts.delete')) {
    return { error: ptBR.contacts.errors.permission };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('delete_contact', {
    p_contact_id: result.data.contactId,
  });
  if (error) {
    return {
      error: errorMessage(error, ptBR.contacts.delete.error),
    };
  }

  revalidatePath('/contatos');
  revalidatePath('/conversas');
  revalidatePath('/pipeline');
  revalidatePath('/agenda');
  revalidatePath('/tarefas');
  return { ok: true };
}

export async function updateContactAssigneeAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const user = await getCurrentUser();
  const id = parseContactId(contactId);
  const result = contactAssigneeSchema.safeParse({
    assignee_id: formData.get('assignee_id') ?? 'none',
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.assignee
        : firstIssue(result.error),
    };
  }

  const canReassign = user.permissions.includes('contacts.reassign');
  const canClaim = user.permissions.includes('contacts.claim');
  if (!canReassign && !canClaim) {
    return { error: ptBR.contacts.errors.claimPermission };
  }

  const supabase = await createClient();
  let assigneeFields:
    | Pick<
        Database['public']['Tables']['contacts']['Update'],
        'assignee_kind' | 'assignee_user_id'
      >
    | undefined;

  if (canReassign) {
    assigneeFields =
      result.data.assignee_id === 'none'
        ? { assignee_kind: 'none', assignee_user_id: null }
        : {
            assignee_kind: 'user',
            assignee_user_id: result.data.assignee_id,
          };
  } else {
    const { data: contact, error } = await supabase
      .from('contacts')
      .select('assignee_user_id')
      .eq('id', id)
      .maybeSingle();

    if (error || !contact) {
      return { error: ptBR.contacts.errors.notFound };
    }

    if (contact.assignee_user_id !== null) {
      return { error: ptBR.contacts.errors.assignedElsewhere };
    }

    assigneeFields = {
      assignee_kind: 'user',
      assignee_user_id: user.id,
    };
  }

  const { data, error } = await supabase
    .from('contacts')
    .update(assigneeFields)
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return {
      error: errorMessage(error, ptBR.contacts.errors.assignee),
    };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function addContactTagAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  const result = contactTagSchema.safeParse({
    tag_id: formData.get('tag_id'),
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.tag
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('contact_tags').insert({
    contact_id: id,
    tag_id: result.data.tag_id,
  });

  if (error && error.code !== '23505') {
    return { error: errorMessage(error, ptBR.contacts.errors.tag) };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function removeContactTagAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  const result = contactTagSchema.safeParse({
    tag_id: formData.get('tag_id'),
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.tag
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('contact_tags')
    .delete()
    .eq('contact_id', id)
    .eq('tag_id', result.data.tag_id);

  if (error) {
    return { error: errorMessage(error, ptBR.contacts.errors.tag) };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function addContactNoteAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const user = await getCurrentUser();
  const id = parseContactId(contactId);
  const result = contactNoteSchema.safeParse({
    text: formData.get('text'),
  });

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.note
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('activities').insert({
    contact_id: id,
    type: 'note',
    payload: { text: result.data.text },
    actor_kind: 'user',
    actor_id: user.id,
  });

  if (error) {
    return { error: errorMessage(error, ptBR.contacts.errors.note) };
  }

  revalidateContact(id);
  return { ok: true };
}

export async function importContactsAction(
  rows: unknown,
): Promise<ContactImportActionResult> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('contacts.import')) {
    return {
      created: 0,
      updated: 0,
      errors: [],
      error: ptBR.contacts.errors.permission,
    };
  }

  const result = contactImportRowsSchema.safeParse(rows);
  if (!result.success) {
    return {
      created: 0,
      updated: 0,
      errors: [],
      error: ptBR.contacts.import.invalidData,
    };
  }

  const supabase = await createClient();
  let created = 0;
  let updated = 0;
  const errors: ContactImportError[] = [];

  for (let offset = 0; offset < result.data.length; offset += 500) {
    const chunk = result.data.slice(offset, offset + 500);
    const { data, error } = await supabase.rpc('import_contacts', {
      p_rows:
        chunk as unknown as Database['public']['Functions']['import_contacts']['Args']['p_rows'],
    });

    if (error) {
      revalidatePath('/contatos');
      revalidatePath('/pipeline');
      return {
        created,
        updated,
        errors,
        error:
          error.code === '42501'
            ? ptBR.contacts.errors.permission
            : ptBR.contacts.import.actionError,
      };
    }

    const batch = contactImportResultSchema.safeParse(data);
    if (!batch.success) {
      revalidatePath('/contatos');
      revalidatePath('/pipeline');
      return {
        created,
        updated,
        errors,
        error: ptBR.contacts.import.actionError,
      };
    }

    created += batch.data.created;
    updated += batch.data.updated;
    errors.push(...batch.data.errors);
  }

  revalidatePath('/contatos');
  revalidatePath('/pipeline');
  return { created, updated, errors };
}
