import { AiInstructionsForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiInstructionsPage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return <AiInstructionsForm settings={settings} updatedLabel={updatedLabel} />;
}
