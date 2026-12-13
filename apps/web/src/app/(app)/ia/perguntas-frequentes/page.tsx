import { AiFaqsForm } from '@/components/ai/ai-faqs-form';
import { loadAiFaqs, loadAiSettingsData } from '@/lib/ai/data';

export default async function AiFaqsPage() {
  const [{ settings, updatedLabel }, faqs] = await Promise.all([
    loadAiSettingsData(),
    loadAiFaqs(),
  ]);

  return (
    <AiFaqsForm faqs={faqs} settings={settings} updatedLabel={updatedLabel} />
  );
}
