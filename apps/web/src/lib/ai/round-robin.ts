import 'server-only';

import type { Database } from '@zenthor/db';
import type { SupabaseClient } from '@supabase/supabase-js';

type RoundRobinProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'full_name' | 'id' | 'rr_order'
>;

export function selectNextRoundRobinSeller(
  profiles: RoundRobinProfile[],
  lastUserId: string | null,
): { id: string; name: string } | null {
  if (profiles.length === 0) return null;

  const lastIndex = profiles.findIndex(({ id }) => id === lastUserId);
  const seller = profiles[(lastIndex + 1) % profiles.length];
  return seller ? { id: seller.id, name: seller.full_name } : null;
}

export async function nextRoundRobinSeller(
  admin: SupabaseClient<Database>,
): Promise<{ id: string; name: string } | null> {
  const [{ data: profiles, error: profilesError }, { data: state, error }] =
    await Promise.all([
      admin
        .from('profiles')
        .select('id, full_name, rr_order')
        .eq('active', true)
        .eq('rr_enabled', true)
        .order('rr_order')
        .order('id'),
      admin
        .from('round_robin_state')
        .select('last_user_id')
        .eq('id', 1)
        .maybeSingle(),
    ]);

  if (profilesError || error) {
    throw new Error('Could not load round-robin seller.');
  }

  return selectNextRoundRobinSeller(
    profiles ?? [],
    state?.last_user_id ?? null,
  );
}
