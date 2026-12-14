'use server';

import { TIMEZONE, zonedLocalTimeToDate } from '@zenthor/core';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { buildContactsQuery } from '@/lib/contacts/query';
import {
  taskFormSchema,
  taskIdSchema,
  taskStatusSchema,
} from '@/lib/tasks/schemas';
import { createClient } from '@/lib/supabase/server';
import type { VisitContactOption } from '@/lib/visits/types';
import { ptBR } from '@/lib/i18n/pt-BR';

function errorMessage(code: string | undefined) {
  if (code === '42501')
    return 'Você não tem permissão para alterar esta tarefa.';
  if (code === '23503')
    return 'Confira o contato e o responsável selecionados.';
  return 'Não foi possível salvar a tarefa. Tente novamente.';
}

function revalidateTaskPaths(contactId?: string | null) {
  revalidatePath('/tarefas');
  revalidatePath('/contatos');
  if (contactId) revalidatePath(`/contatos/${contactId}`);
}

export async function searchTaskContactsAction(
  query: string,
): Promise<{ contacts: VisitContactOption[]; error?: string }> {
  const search = query.trim();
  if (search.length < 2 || search.length > 80) return { contacts: [] };

  const [supabase, user] = await Promise.all([
    createClient(),
    getCurrentUser(),
  ]);
  const { data, error } = await buildContactsQuery(supabase, {
    currentUserId: user.id,
    q: search,
    excludeAnonymized: true,
  }).limit(20);
  if (error)
    return { contacts: [], error: 'Não foi possível buscar contatos.' };

  const assigneeIds = [
    ...new Set(
      (data ?? []).flatMap(({ assignee_user_id }) =>
        assignee_user_id ? [assignee_user_id] : [],
      ),
    ),
  ];
  const { data: assignees, error: assigneesError } =
    assigneeIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', assigneeIds)
      : { data: [], error: null };
  if (assigneesError) {
    return { contacts: [], error: 'Não foi possível buscar contatos.' };
  }
  const assigneeNames = new Map(
    (assignees ?? []).map(({ id, full_name }) => [id, full_name]),
  );

  return {
    contacts: (data ?? []).map((contact) => ({
      id: contact.id,
      name: contact.name,
      phone: contact.phone_e164,
      modelInterestId: contact.model_interest_id,
      assigneeUserId: contact.assignee_user_id,
      assigneeName: contact.assignee_user_id
        ? (assigneeNames.get(contact.assignee_user_id) ?? null)
        : null,
    })),
  };
}

export async function saveTaskAction(
  taskId: string | null,
  values: unknown,
): Promise<{ taskId: string } | { error: string }> {
  const parsed = taskFormSchema.safeParse(values);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? 'Confira os dados da tarefa.',
    };
  }

  const user = await getCurrentUser();
  const canReassign = user.permissions.includes('contacts.reassign');
  if (!canReassign && parsed.data.assigneeId !== user.id && !taskId) {
    return { error: 'Você não tem permissão para alterar o responsável.' };
  }

  let dueAt: string;
  try {
    dueAt = zonedLocalTimeToDate(
      parsed.data.dueDate,
      parsed.data.dueTime,
      TIMEZONE,
    ).toISOString();
  } catch {
    return { error: 'Confira a data e o horário da tarefa.' };
  }

  const supabase = await createClient();
  if (taskId) {
    if (!taskIdSchema.safeParse(taskId).success) {
      return { error: 'Tarefa não encontrada.' };
    }
    const { data: existing, error: readError } = await supabase
      .from('tasks')
      .select('id, origin, contact_id, assignee_id')
      .eq('id', taskId)
      .maybeSingle();
    if (readError || !existing) {
      return { error: 'Tarefa não encontrada.' };
    }
    if (!canReassign && parsed.data.assigneeId !== existing.assignee_id) {
      return { error: 'Você não tem permissão para alterar o responsável.' };
    }

    const commonFields = {
      assignee_id: parsed.data.assigneeId,
      due_at: dueAt,
      priority: parsed.data.priority,
      suggested_message: parsed.data.suggestedMessage,
    };
    const fields =
      existing.origin === 'manual'
        ? {
            ...commonFields,
            title: parsed.data.title,
            type: parsed.data.type,
            ...(parsed.data.contactId !== undefined
              ? { contact_id: parsed.data.contactId }
              : {}),
          }
        : commonFields;
    const { data, error } = await supabase
      .from('tasks')
      .update(fields)
      .eq('id', taskId)
      .select('id, contact_id')
      .maybeSingle();
    if (error || !data) return { error: errorMessage(error?.code) };

    revalidateTaskPaths(data.contact_id ?? existing.contact_id);
    return { taskId: data.id };
  }

  const { data, error } = await supabase
    .from('tasks')
    .insert({
      title: parsed.data.title,
      type: parsed.data.type,
      contact_id: parsed.data.contactId ?? null,
      assignee_id: parsed.data.assigneeId,
      due_at: dueAt,
      priority: parsed.data.priority,
      suggested_message: parsed.data.suggestedMessage,
      origin: 'manual',
    })
    .select('id, contact_id')
    .single();
  if (error || !data) return { error: errorMessage(error?.code) };

  revalidateTaskPaths(data.contact_id);
  return { taskId: data.id };
}

export async function updateTaskStatusAction(
  taskId: string,
  status: 'open' | 'done',
): Promise<{ ok: true } | { error: string }> {
  await getCurrentUser();
  if (
    !taskIdSchema.safeParse(taskId).success ||
    !taskStatusSchema.safeParse(status).success
  ) {
    return { error: 'Confira os dados da tarefa.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tasks')
    .update({ status })
    .eq('id', taskId)
    .select('id, contact_id')
    .maybeSingle();
  if (error || !data) return { error: errorMessage(error?.code) };

  revalidateTaskPaths(data.contact_id);
  return { ok: true };
}

export async function updateTaskStatusesAction(
  taskIds: string[],
  status: 'open' | 'done',
): Promise<{ ok: true; updatedIds: string[] } | { error: string }> {
  await getCurrentUser();
  if (
    !Array.isArray(taskIds) ||
    taskIds.length === 0 ||
    taskIds.length > 100 ||
    new Set(taskIds).size !== taskIds.length ||
    !taskIds.every((taskId) => taskIdSchema.safeParse(taskId).success) ||
    !taskStatusSchema.safeParse(status).success
  ) {
    return { error: ptBR.tasks.invalidTaskSelection };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('tasks')
    .update({ status })
    .in('id', taskIds)
    .select('id, contact_id');
  if (error || !data || data.length === 0) {
    return { error: errorMessage(error?.code) };
  }

  for (const task of data) revalidateTaskPaths(task.contact_id);
  return { ok: true, updatedIds: data.map(({ id }) => id) };
}

export async function completeTaskFromConversationAction(
  taskId: string,
  conversationId: string,
): Promise<{ ok: true } | { error: string }> {
  await getCurrentUser();
  if (
    !taskIdSchema.safeParse(taskId).success ||
    !taskIdSchema.safeParse(conversationId).success
  ) {
    return { error: 'Tarefa não encontrada.' };
  }

  const supabase = await createClient();
  const [{ data: task, error: taskError }, { data: conversation }] =
    await Promise.all([
      supabase
        .from('tasks')
        .select('id, contact_id, status')
        .eq('id', taskId)
        .maybeSingle(),
      supabase
        .from('conversations')
        .select('contact_id')
        .eq('id', conversationId)
        .maybeSingle(),
    ]);
  if (
    taskError ||
    !task ||
    !conversation ||
    !task.contact_id ||
    task.contact_id !== conversation.contact_id ||
    task.status !== 'open'
  ) {
    return { error: 'A tarefa não corresponde a esta conversa.' };
  }

  const { data, error } = await supabase
    .from('tasks')
    .update({ status: 'done' })
    .eq('id', task.id)
    .eq('status', 'open')
    .select('id, contact_id')
    .maybeSingle();
  if (error || !data) return { error: errorMessage(error?.code) };

  revalidateTaskPaths(data.contact_id);
  return { ok: true };
}
