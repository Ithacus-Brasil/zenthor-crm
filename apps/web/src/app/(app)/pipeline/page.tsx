import { PipelineBoard } from '@/components/pipeline/pipeline-board';
import { getCurrentUser } from '@/lib/auth/current-user';
import type { PipelineSearchParams } from '@/lib/pipeline/filters';
import { loadPipelineData } from '@/lib/pipeline/page-data';
import { loadVisitDialogData } from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/server';

type PipelinePageProps = {
  searchParams: Promise<PipelineSearchParams>;
};

export default async function PipelinePage({
  searchParams,
}: PipelinePageProps) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const supabase = await createClient();
  const [data, visitDialogData] = await Promise.all([
    loadPipelineData(supabase, params, user.id, user.permissions),
    loadVisitDialogData(supabase, user.id, user.permissions),
  ]);

  return <PipelineBoard data={data} visitDialogData={visitDialogData} />;
}
