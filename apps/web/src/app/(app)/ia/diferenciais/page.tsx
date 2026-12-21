import { ProductSellerNotesForm } from '@/components/ai/product-seller-notes-form';
import { loadAiSettingsData, loadProductSellerNotes } from '@/lib/ai/data';

export default async function ProductDifferentiatorsPage() {
  const [{ settings, updatedLabel }, products] = await Promise.all([
    loadAiSettingsData(),
    loadProductSellerNotes(),
  ]);

  return (
    <ProductSellerNotesForm
      enabled={settings.enabled}
      products={products}
      updatedLabel={updatedLabel}
    />
  );
}
