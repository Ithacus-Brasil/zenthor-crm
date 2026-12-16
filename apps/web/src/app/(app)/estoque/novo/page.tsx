import { notFound } from 'next/navigation';
import { ProductCreatePageForm } from '@/components/inventory/product-create-page-form';
import { getCurrentUser } from '@/lib/auth/current-user';

export default async function NewProductPage() {
  const user = await getCurrentUser();

  if (!user.permissions.includes('inventory.edit')) {
    notFound();
  }

  return (
    <ProductCreatePageForm
      canEditPrice={user.permissions.includes('prices.edit')}
    />
  );
}
