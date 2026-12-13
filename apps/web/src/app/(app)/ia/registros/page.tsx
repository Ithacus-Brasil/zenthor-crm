import { AiRecordsPlaceholder } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiRecordsPage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return (
    <AiRecordsPlaceholder settings={settings} updatedLabel={updatedLabel} />
  );
}
