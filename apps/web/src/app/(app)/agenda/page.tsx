import { AgendaClient } from '@/components/agenda/agenda-client';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseAgendaUrlState } from '@/lib/agenda/calendar';
import { loadAgendaPageData } from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/server';

type AgendaSearchParams = {
  data?: string | string[];
  vendedor?: string | string[];
  visao?: string | string[];
};

export const dynamic = 'force-dynamic';

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<AgendaSearchParams>;
}) {
  const [params, user, supabase] = await Promise.all([
    searchParams,
    getCurrentUser(),
    createClient(),
  ]);
  const state = parseAgendaUrlState(params);
  const data = await loadAgendaPageData(
    supabase,
    state,
    user.id,
    user.permissions,
  );

  return <AgendaClient data={data} />;
}
