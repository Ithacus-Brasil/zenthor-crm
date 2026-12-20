'use server';

import { normalizePhoneBR } from '@zenthor/core';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export type StartConversationError =
  | 'invalid_phone'
  | 'contact_not_visible'
  | 'contact_anonymized'
  | 'contact_without_phone'
  | 'no_channel'
  | 'failed';

const startConversationInputSchema = z.union([
  z.object({ contactId: z.string().uuid() }).strict(),
  z
    .object({
      phone: z.string(),
      name: z.string().max(120).optional(),
    })
    .strict(),
]);

const rpcErrors: Record<string, StartConversationError> = {
  invalid_phone: 'invalid_phone',
  contact_not_visible: 'contact_not_visible',
  contact_anonymized: 'contact_anonymized',
  contact_without_phone: 'contact_without_phone',
  no_channel: 'no_channel',
};

export async function startConversationAction(input: unknown) {
  const parsed = startConversationInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: 'failed' as const };
  }

  let args: { p_contact_id: string } | { p_phone: string; p_name?: string };

  if ('contactId' in parsed.data) {
    args = { p_contact_id: parsed.data.contactId };
  } else {
    const phone = normalizePhoneBR(parsed.data.phone);
    if (!phone) {
      return { ok: false as const, error: 'invalid_phone' as const };
    }
    args = { p_phone: phone };
    if (parsed.data.name !== undefined) {
      args.p_name = parsed.data.name;
    }
  }

  try {
    const supabase = await createClient();
    const { data: conversationId, error } = await supabase.rpc(
      'start_conversation',
      args,
    );
    if (error) {
      return {
        ok: false as const,
        error: rpcErrors[error.message] ?? 'failed',
      };
    }
    if (!conversationId) {
      return { ok: false as const, error: 'failed' as const };
    }

    revalidatePath('/conversas');
    return { ok: true as const, conversationId };
  } catch {
    return { ok: false as const, error: 'failed' as const };
  }
}
