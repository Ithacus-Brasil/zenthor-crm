'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';

const channelIdSchema = z.string().uuid();

async function requestChannelCommand(
  channelId: string,
  command: 'connect' | 'reconnect' | 'logout',
) {
  const user = await getCurrentUser();
  if (!user.permissions.includes('whatsapp.manage')) {
    throw new Error(ptBR.settings.whatsapp.noPermission);
  }

  const parsedChannelId = channelIdSchema.safeParse(channelId);
  if (!parsedChannelId.success) {
    throw new Error(ptBR.settings.whatsapp.commandError);
  }

  const supabase = await createClient();
  const { data: channel, error: channelError } = await supabase
    .from('channels')
    .select('id')
    .eq('id', parsedChannelId.data)
    .maybeSingle();

  if (channelError || !channel) {
    throw new Error(ptBR.settings.whatsapp.commandError);
  }

  const { error } = await supabase
    .from('channel_commands')
    .insert({ channel_id: channel.id, command });

  if (error) {
    throw new Error(ptBR.settings.whatsapp.commandError);
  }

  revalidatePath('/configuracoes/whatsapp');
}

export async function connectChannelAction(
  channelId: string,
  _formData: FormData,
) {
  await requestChannelCommand(channelId, 'connect');
}

export async function reconnectChannelAction(
  channelId: string,
  _formData: FormData,
) {
  await requestChannelCommand(channelId, 'reconnect');
}

export async function logoutChannelAction(
  channelId: string,
  _formData: FormData,
) {
  await requestChannelCommand(channelId, 'logout');
}
