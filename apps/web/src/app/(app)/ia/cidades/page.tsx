import { AiCitiesForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiCitiesPage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return <AiCitiesForm settings={settings} updatedLabel={updatedLabel} />;
}
