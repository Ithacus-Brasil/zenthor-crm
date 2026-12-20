import { AiHandoffForm } from '@/components/ai/ai-handoff-form';
import {
  loadAiRoundRobinProfiles,
  loadAiSettingsData,
  loadAiWorkshopProfiles,
} from '@/lib/ai/data';

export default async function AiHandoffPage() {
  const [{ settings, updatedLabel }, profiles, workshopProfiles] =
    await Promise.all([
      loadAiSettingsData(),
      loadAiRoundRobinProfiles(),
      loadAiWorkshopProfiles(),
    ]);

  return (
    <AiHandoffForm
      profiles={profiles}
      settings={settings}
      updatedLabel={updatedLabel}
      workshopProfiles={workshopProfiles}
    />
  );
}
