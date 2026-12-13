'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcut,
} from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';
import { settingsRecordIdSchema } from '@/lib/settings/schemas';
import { createClient } from '@/lib/supabase/server';
import type { SettingsActionState } from './actions';

const settingsPath = '/ajustes/respostas-rapidas';

function getFormString(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

function parseQuickReplyForm(formData: FormData) {
  const shortcut = normalizeQuickReplyShortcut(
    getFormString(formData, 'shortcut'),
  );
  const title = getFormString(formData, 'title').trim();
  const body = getFormString(formData, 'body');
  const active = ['true', 'on'].includes(getFormString(formData, 'active'));

  if (!isValidQuickReplyShortcut(shortcut)) {
    return { error: ptBR.settings.quickReplies.invalidShortcut };
  }
  if (!title) return { error: ptBR.settings.quickReplies.titleRequired };
  if (title.length > 80) {
    return { error: ptBR.settings.quickReplies.titleTooLong };
  }
  if (!body.trim()) return { error: ptBR.settings.quickReplies.bodyRequired };
  if (body.length > 4096) {
    return { error: ptBR.settings.quickReplies.bodyTooLong };
  }

  return { data: { shortcut, title, body, active } };
}

async function hasPermission() {
  const user = await getCurrentUser();
  return user.permissions.includes('templates.edit');
}

function actionError(error: { code?: string } | null) {
  if (error?.code === '23505') {
    return ptBR.settings.quickReplies.duplicateShortcut;
  }
  return ptBR.settings.quickReplies.loadError;
}

export async function createQuickReplyAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.quickReplies.noPermission };
  }
  const parsed = parseQuickReplyForm(formData);
  if ('error' in parsed) return parsed;

  const supabase = await createClient();
  const { data: lastReply, error: positionError } = await supabase
    .from('quick_replies')
    .select('position')
    .eq('kind', 'quick_reply')
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (positionError) return { error: ptBR.settings.quickReplies.loadError };

  const { error } = await supabase.from('quick_replies').insert({
    ...parsed.data,
    kind: 'quick_reply',
    position: (lastReply?.position ?? 0) + 1,
  });
  if (error) return { error: actionError(error) };

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function updateQuickReplyAction(
  replyId: string,
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.quickReplies.noPermission };
  }
  const id = settingsRecordIdSchema.safeParse(replyId);
  if (!id.success) return { error: ptBR.settings.validation.invalidSettingsId };
  const parsed = parseQuickReplyForm(formData);
  if ('error' in parsed) return parsed;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('quick_replies')
    .update(parsed.data)
    .eq('id', id.data)
    .eq('kind', 'quick_reply')
    .select('id')
    .maybeSingle();
  if (error || !data) {
    return {
      error: error ? actionError(error) : ptBR.settings.quickReplies.loadError,
    };
  }

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function setQuickReplyActiveAction(
  replyId: string,
  active: boolean,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.quickReplies.noPermission };
  }
  const id = settingsRecordIdSchema.safeParse(replyId);
  if (!id.success) return { error: ptBR.settings.validation.invalidSettingsId };

  const supabase = await createClient();
  const { error } = await supabase
    .from('quick_replies')
    .update({ active })
    .eq('id', id.data)
    .eq('kind', 'quick_reply');
  if (error) return { error: ptBR.settings.quickReplies.activeUpdated };

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function deleteQuickReplyAction(
  replyId: string,
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.quickReplies.noPermission };
  }
  const id = settingsRecordIdSchema.safeParse(replyId);
  if (!id.success) return { error: ptBR.settings.validation.invalidSettingsId };

  const supabase = await createClient();
  const { error } = await supabase
    .from('quick_replies')
    .delete()
    .eq('id', id.data)
    .eq('kind', 'quick_reply');
  if (error) return { error: ptBR.settings.quickReplies.deleteError };

  revalidatePath(settingsPath);
  return { ok: true };
}

export async function moveQuickReplyAction(
  replyId: string,
  direction: 'up' | 'down',
): Promise<SettingsActionState> {
  if (!(await hasPermission())) {
    return { error: ptBR.settings.quickReplies.noPermission };
  }
  const id = settingsRecordIdSchema.safeParse(replyId);
  if (!id.success || !['up', 'down'].includes(direction)) {
    return { error: ptBR.settings.validation.invalidSettingsId };
  }

  const supabase = await createClient();
  const { data: replies, error: loadError } = await supabase
    .from('quick_replies')
    .select('id, position, title')
    .eq('kind', 'quick_reply')
    .order('position')
    .order('title');
  if (loadError) return { error: ptBR.settings.quickReplies.reorderError };

  const currentIndex = (replies ?? []).findIndex(
    (reply) => reply.id === id.data,
  );
  const neighborIndex = currentIndex + (direction === 'up' ? -1 : 1);
  const current = replies?.[currentIndex];
  const neighbor = replies?.[neighborIndex];
  if (!current || !neighbor) return { ok: true };

  const { error: firstError } = await supabase
    .from('quick_replies')
    .update({ position: neighbor.position })
    .eq('id', current.id)
    .eq('kind', 'quick_reply');
  if (firstError) return { error: ptBR.settings.quickReplies.reorderError };

  const { error: secondError } = await supabase
    .from('quick_replies')
    .update({ position: current.position })
    .eq('id', neighbor.id)
    .eq('kind', 'quick_reply');
  if (secondError) return { error: ptBR.settings.quickReplies.reorderError };

  revalidatePath(settingsPath);
  return { ok: true };
}
