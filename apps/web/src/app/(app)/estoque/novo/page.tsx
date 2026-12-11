import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductForm } from '@/components/inventory/product-form';
import { Button } from '@/components/ui/button';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function NewProductPage() {
  const user = await getCurrentUser();

  if (!user.permissions.includes('inventory.edit')) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-3">
        <Button asChild variant="link">
          <Link href="/estoque">{ptBR.inventory.cancel}</Link>
        </Button>
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-neutral-950">
            {ptBR.inventory.createTitle}
          </h1>
          <p className="text-neutral-600">{ptBR.inventory.createDescription}</p>
        </div>
      </header>
      <ProductForm
        canEditPrice={user.permissions.includes('prices.edit')}
        editable
      />
    </div>
  );
}
