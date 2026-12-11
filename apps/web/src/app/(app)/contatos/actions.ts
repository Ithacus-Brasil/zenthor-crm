'use server';

import type { Database } from '@zenthor/db';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormActionState } from '@/lib/forms';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  contactAssigneeSchema,
  contactEditSchema,
  contactNoteSchema,
  contactRecordIdSchema,
  contactStageSchema,
  contactTagSchema,
  createContactSchema,
} from '@/lib/contacts/schemas';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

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
    return { error: firstIssue(result.error) };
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
      return { error: errorMessage(tagError, ptBR.contacts.errors.tag) };
    }
  }

  revalidateContact(contact.id);
  redirect(`/contatos/${contact.id}`);
}

export async function updateContactAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const id = parseContactId(contactId);
  const result = contactEditSchema.safeParse(contactFormValues(formData));

  if (!id || !result.success) {
    return {
      error: result.success
        ? ptBR.contacts.errors.save
        : firstIssue(result.error),
    };
  }

  const supabase = await createClient();
  const { data: current, error: loadError } = await supabase
    .from('contacts')
    .select(
      'name, phone_e164, city, model_interest_id, source_type, source_detail_id, notes, opt_out',
    )
    .eq('id', id)
    .maybeSingle();

  if (loadError || !current) {
    return { error: ptBR.contacts.errors.notFound };
  }

  const updates: Database['public']['Tables']['contacts']['Update'] = {};
  const fields: Array<
    [
      keyof Pick<
        Database['public']['Tables']['contacts']['Row'],
        | 'name'
        | 'phone_e164'
        | 'city'
        | 'model_interest_id'
        | 'source_type'
        | 'source_detail_id'
        | 'notes'
        | 'opt_out'
      >,
      unknown,
    ]
  > = [
    ['name', result.data.name],
    ['phone_e164', result.data.phone],
    ['city', result.data.city],
    ['model_interest_id', result.data.model_interest_id],
    ['source_type', result.data.source_type],
    ['source_detail_id', result.data.source_detail_id],
    ['notes', result.data.notes],
    ['opt_out', result.data.opt_out],
  ];

  for (const [field, value] of fields) {
    if (current[field] !== value) {
      Object.assign(updates, { [field]: value });
    }
  }

  if (Object.keys(updates).length === 0) {
    return { ok: true };
  }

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
  const { data, error } = await supabase
    .from('contacts')
    .update({ stage_id: result.data.stage_id })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { error: errorMessage(error, ptBR.contacts.errors.stage) };
  }

  revalidateContact(id);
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

  const supabase = await createClient();
  const canReassign = user.permissions.includes('contacts.reassign');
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
