import { AiRulesForm } from '@/components/ai/ai-rules-form';
import { loadAiRules, loadAiSettingsData } from '@/lib/ai/data';

export default async function AiRulesPage() {
  const [{ settings, updatedLabel }, rules] = await Promise.all([
    loadAiSettingsData(),
    loadAiRules(),
  ]);

  return (
    <AiRulesForm
      rules={rules}
      settings={settings}
      updatedLabel={updatedLabel}
    />
  );
}
