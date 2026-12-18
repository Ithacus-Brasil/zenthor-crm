import { AiLogsClient } from '@/components/ai/ai-logs-client';
import { loadAiLogSummary, loadAiLogsPage } from '@/lib/ai/logs-data';
import type { AiLogFilter } from '@/lib/ai/logs-data';
import { createClient } from '@/lib/supabase/server';

function parseFilter(value: string | string[] | undefined): AiLogFilter {
  return value === 'ao-vivo' || value === 'teste' ? value : 'todos';
}

export default async function AiRecordsPage({
  searchParams,
}: {
  searchParams: Promise<{ origem?: string | string[] }>;
}) {
  const filter = parseFilter((await searchParams).origem);
  const supabase = await createClient();
  const [summary, page] = await Promise.all([
    loadAiLogSummary(supabase),
    loadAiLogsPage(supabase, filter),
  ]);

  return (
    <AiLogsClient
      filter={filter}
      initialCursor={page.nextCursor}
      initialRows={page.rows}
      summary={summary}
    />
  );
}
