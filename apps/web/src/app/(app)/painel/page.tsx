import { DashboardPanel } from '@/components/dashboard/dashboard-panel';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  loadDashboardPageData,
  type DashboardSearchParams,
} from '@/lib/dashboard/data';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<DashboardSearchParams>;
}) {
  const [params, user, supabase] = await Promise.all([
    searchParams,
    getCurrentUser(),
    createClient(),
  ]);
  const data = await loadDashboardPageData(
    supabase,
    params,
    undefined,
    user.permissions.includes('costs.manage'),
  );

  return (
    <DashboardPanel
      canEditTarget={user.permissions.includes('targets.edit')}
      currentUserId={user.id}
      data={data}
    />
  );
}
