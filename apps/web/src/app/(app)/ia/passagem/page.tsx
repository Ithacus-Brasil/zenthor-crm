import { AiHandoffForm } from '@/components/ai/ai-handoff-form';
import { loadAiRoundRobinProfiles, loadAiSettingsData } from '@/lib/ai/data';

export default async function AiHandoffPage() {
  const [{ settings, updatedLabel }, profiles] = await Promise.all([
    loadAiSettingsData(),
    loadAiRoundRobinProfiles(),
  ]);

  return (
    <AiHandoffForm
      profiles={profiles}
      settings={settings}
      updatedLabel={updatedLabel}
    />
  );
}
