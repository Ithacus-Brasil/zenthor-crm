import { AiPaymentForm } from '@/components/ai/ai-basic-forms';
import { loadAiSettingsData, loadPaymentMethods } from '@/lib/ai/data';

export default async function AiPaymentPage() {
  const [{ settings, updatedLabel }, methods] = await Promise.all([
    loadAiSettingsData(),
    loadPaymentMethods(),
  ]);

  return (
    <AiPaymentForm
      methods={methods}
      settings={settings}
      updatedLabel={updatedLabel}
    />
  );
}
