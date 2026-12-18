import { AiQualificationForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiQualificationPage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return (
    <AiQualificationForm settings={settings} updatedLabel={updatedLabel} />
  );
}
