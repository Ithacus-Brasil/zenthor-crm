import { AiPaymentForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData } from '@/lib/ai/data';

export default async function AiPaymentPage() {
  const { settings, updatedLabel } = await loadAiSettingsData();

  return <AiPaymentForm settings={settings} updatedLabel={updatedLabel} />;
}
