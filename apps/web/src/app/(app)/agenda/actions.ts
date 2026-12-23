'use server';

import { revalidatePath } from 'next/cache';
import { buildContactsQuery } from '@/lib/contacts/query';
import { createClient } from '@/lib/supabase/server';
import { mapVisitRpcError } from '@/lib/visits/errors';
import {
  cancelVisitSchema,
  rescheduleVisitSchema,
  scheduleVisitSchema,
  visitIdSchema,
} from '@/lib/visits/schemas';
import type { VisitContactOption } from '@/lib/visits/types';
import { TIMEZONE, zonedLocalTimeToDate } from '@zenthor/core';
import { getCurrentUser } from '@/lib/auth/current-user';

export type VisitActionResult =
  { error: string } | { ok: true; taskId?: string | null; visitId?: string };

function revalidateVisitPages(contactId?: string | null) {
  revalidatePath('/agenda');
  revalidatePath('/pipeline');
  revalidatePath('/conversas');
  revalidatePath('/conversas/[id]', 'page');
  if (contactId) revalidatePath(`/contatos/${contactId}`);
}

async function visitContactId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  visitId: string,
) {
  const { data } = await supabase
    .from('visits')
    .select('contact_id')
    .eq('id', visitId)
    .maybeSingle();
  return data?.contact_id ?? null;
}

export async function searchVisitContactsAction(
  query: string,
): Promise<{ contacts: VisitContactOption[]; error?: string }> {
  const search = query.trim();
  if (search.length < 2 || search.length > 80) return { contacts: [] };

  const [supabase, user] = await Promise.all([
    createClient(),
    getCurrentUser(),
  ]);
  const canScheduleUnassigned =
    user.permissions.includes('contacts.claim') ||
    user.permissions.includes('contacts.reassign');
  const { data: wonStage, error: stageError } = await supabase
    .from('pipeline_stages')
    .select('id')
    .eq('system_kind', 'won')
    .maybeSingle();
  if (stageError) {
    return { contacts: [], error: 'Não foi possível buscar contatos.' };
  }

  const contacts: VisitContactOption[] = [];
  const pageSize = 100;
  let offset = 0;
  for (let page = 0; page < 50 && contacts.length < 20; page += 1) {
    let contactsQuery = buildContactsQuery(supabase, {
      currentUserId: user.id,
      q: search,
      excludeAnonymized: true,
    });
    if (!canScheduleUnassigned) {
      contactsQuery = contactsQuery.not('assignee_user_id', 'is', null);
    }
    const { data, error } = await contactsQuery.range(
      offset,
      offset + pageSize - 1,
    );
    if (error) {
      return { contacts: [], error: 'Não foi possível buscar contatos.' };
    }
    const rows = data ?? [];
    for (const contact of rows) {
      if (wonStage && contact.stage_id === wonStage.id) continue;
      contacts.push({
        id: contact.id,
        name: contact.name,
        phone: contact.phone_e164,
        modelInterestId: contact.model_interest_id,
        assigneeUserId: contact.assignee_user_id,
      });
      if (contacts.length === 20) break;
    }
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  const assigneeIds = [
    ...new Set(
      contacts.flatMap(({ assigneeUserId }) =>
        assigneeUserId ? [assigneeUserId] : [],
      ),
    ),
  ];
  if (assigneeIds.length === 0) return { contacts };

  const { data: assignees, error: assigneesError } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', assigneeIds);
  if (assigneesError) {
    return { contacts: [], error: 'Não foi possível buscar contatos.' };
  }
  const assigneeNames = new Map(
    (assignees ?? []).map(({ id, full_name }) => [id, full_name]),
  );

  return {
    contacts: contacts.map((contact) => ({
      ...contact,
      assigneeName: contact.assigneeUserId
        ? (assigneeNames.get(contact.assigneeUserId) ?? null)
        : null,
    })),
  };
}

export async function scheduleVisitAction(
  input: unknown,
): Promise<VisitActionResult> {
  const parsed = scheduleVisitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Confira os dados da visita antes de salvar.',
    };
  }

  let startsAt: string;
  try {
    startsAt = zonedLocalTimeToDate(
      parsed.data.date,
      parsed.data.time,
      TIMEZONE,
    ).toISOString();
  } catch {
    return { error: 'Selecione uma data e horário válidos.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('schedule_visit', {
    p_contact_id: parsed.data.contactId,
    p_starts_at: startsAt,
    p_seller_id: parsed.data.sellerId,
    p_product_id: parsed.data.productId ?? undefined,
    p_duration_min: parsed.data.durationMin,
    p_notes: parsed.data.notes || undefined,
  });
  if (error || !data) {
    return {
      error: mapVisitRpcError(
        error ?? {},
        'Não foi possível agendar a visita.',
      ),
    };
  }

  revalidateVisitPages(parsed.data.contactId);
  return { ok: true, visitId: data };
}

export async function rescheduleVisitAction(
  input: unknown,
): Promise<VisitActionResult> {
  const parsed = rescheduleVisitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        'Confira os dados da visita antes de salvar.',
    };
  }

  let startsAt: string;
  try {
    startsAt = zonedLocalTimeToDate(
      parsed.data.date,
      parsed.data.time,
      TIMEZONE,
    ).toISOString();
  } catch {
    return { error: 'Selecione uma data e horário válidos.' };
  }

  const supabase = await createClient();
  const contactId = await visitContactId(supabase, parsed.data.visitId);
  const { data, error } = await supabase.rpc('reschedule_visit', {
    p_visit_id: parsed.data.visitId,
    p_starts_at: startsAt,
    p_seller_id: parsed.data.sellerId,
  });
  if (error || !data) {
    return {
      error: mapVisitRpcError(
        error ?? {},
        'Não foi possível remarcar a visita.',
      ),
    };
  }

  revalidateVisitPages(contactId);
  return { ok: true, visitId: data };
}

export async function confirmVisitAction(
  visitId: string,
): Promise<VisitActionResult> {
  const parsed = visitIdSchema.safeParse({ visitId });
  if (!parsed.success) return { error: 'Visita não encontrada.' };
  const supabase = await createClient();
  const contactId = await visitContactId(supabase, parsed.data.visitId);
  const { error } = await supabase.rpc('confirm_visit', {
    p_visit_id: parsed.data.visitId,
  });
  if (error) {
    return {
      error: mapVisitRpcError(error, 'Não foi possível confirmar a visita.'),
    };
  }
  revalidateVisitPages(contactId);
  return { ok: true };
}

export async function cancelVisitAction(
  visitId: string,
  reason: string,
): Promise<VisitActionResult> {
  const parsed = cancelVisitSchema.safeParse({ visitId, reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Motivo inválido.' };
  }
  const supabase = await createClient();
  const contactId = await visitContactId(supabase, parsed.data.visitId);
  const { error } = await supabase.rpc('cancel_visit', {
    p_visit_id: parsed.data.visitId,
    p_reason: parsed.data.reason || undefined,
  });
  if (error) {
    return {
      error: mapVisitRpcError(error, 'Não foi possível cancelar a visita.'),
    };
  }
  revalidateVisitPages(contactId);
  return { ok: true };
}

export async function markVisitAttendedAction(
  visitId: string,
): Promise<VisitActionResult> {
  const parsed = visitIdSchema.safeParse({ visitId });
  if (!parsed.success) return { error: 'Visita não encontrada.' };
  const supabase = await createClient();
  const contactId = await visitContactId(supabase, parsed.data.visitId);
  const { error } = await supabase.rpc('mark_visit_attended', {
    p_visit_id: parsed.data.visitId,
  });
  if (error) {
    return {
      error: mapVisitRpcError(error, 'Não foi possível registrar a presença.'),
    };
  }
  revalidateVisitPages(contactId);
  return { ok: true };
}

export async function markVisitNoShowAction(
  visitId: string,
): Promise<VisitActionResult> {
  const parsed = visitIdSchema.safeParse({ visitId });
  if (!parsed.success) return { error: 'Visita não encontrada.' };
  const supabase = await createClient();
  const contactId = await visitContactId(supabase, parsed.data.visitId);
  const { data, error } = await supabase.rpc('mark_visit_no_show', {
    p_visit_id: parsed.data.visitId,
  });
  if (error) {
    return {
      error: mapVisitRpcError(error, 'Não foi possível registrar a ausência.'),
    };
  }
  revalidateVisitPages(contactId);
  return { ok: true, taskId: data ?? null };
}
