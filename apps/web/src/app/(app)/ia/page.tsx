import { AiOverview } from '@/components/ai/ai-overview';
import type { AiOverviewSummary } from '@/components/ai/ai-overview';
import { loadAiSettingsData } from '@/lib/ai/data';
import { loadAiLogSummary } from '@/lib/ai/logs-data';
import { createClient } from '@/lib/supabase/server';

async function loadSummary(): Promise<AiOverviewSummary | null> {
  try {
    const summary = await loadAiLogSummary(await createClient());
    return {
      responseCount: summary.responseCount,
      testCount: summary.testCount,
      costUsd: summary.costUsd,
    };
  } catch {
    return null;
  }
}

export default async function IaPage() {
  const [{ settings, updatedLabel }, summary] = await Promise.all([
    loadAiSettingsData(),
    loadSummary(),
  ]);

  return (
    <AiOverview
      enabled={settings.enabled}
      summary={summary}
      updatedLabel={updatedLabel}
    />
  );
}
