'use server';

import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { loadAiLogsPage } from '@/lib/ai/logs-data';
import { createClient } from '@/lib/supabase/server';

const loadMoreSchema = z.object({
  filter: z.enum(['todos', 'ao-vivo', 'teste']),
  cursor: z.object({
    createdAt: z.string().datetime({ offset: true }),
    id: z.string().uuid(),
  }),
});

export async function loadMoreAiLogsAction(input: unknown) {
  const user = await getCurrentUser();
  if (!user.permissions.includes('ai.configure')) {
    return { error: 'forbidden' as const };
  }

  const parsed = loadMoreSchema.safeParse(input);
  if (!parsed.success) return { error: 'invalid_input' as const };

  const supabase = await createClient();
  return loadAiLogsPage(supabase, parsed.data.filter, parsed.data.cursor);
}
