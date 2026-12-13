import { AiToneForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiTonePage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return <AiToneForm settings={settings} updatedLabel={updatedLabel} />;
}
