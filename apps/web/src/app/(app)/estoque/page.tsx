import Link from 'next/link';
import { formatCurrencyBRL } from '@zenthor/core';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getCurrentUser } from '@/lib/auth/current-user';
import { totalUnits, variantBadges } from '@/lib/inventory/helpers';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type StockPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function StockPage({ searchParams }: StockPageProps) {
  const [{ inativos }, user] = await Promise.all([
    searchParams,
    getCurrentUser(),
  ]);
  const showInactive = inativos === '1';
  const supabase = await createClient();
  const { data: allProducts, error: productsError } = await supabase
    .from('products')
    .select('id, brand, model, version, year, price, active, position')
    .order('position')
    .order('brand')
    .order('model');
  const products = (allProducts ?? []).filter(
    (product) => showInactive || product.active,
  );
  const productIds = products.map((product) => product.id);
  const variantsByProduct = new Map<
    string,
    { color: string; color_hex: string | null; quantity: number }[]
  >();
  let variantsError = false;

  if (productIds.length > 0) {
    const { data: variants, error } = await supabase
      .from('product_variants')
      .select('product_id, color, color_hex, quantity')
      .in('product_id', productIds)
      .order('color');

    variantsError = Boolean(error);
    for (const variant of variants ?? []) {
      const current = variantsByProduct.get(variant.product_id) ?? [];
      current.push(variant);
      variantsByProduct.set(variant.product_id, current);
    }
  }

  const canCreate = user.permissions.includes('inventory.edit');
  const noModelsMessage =
    !showInactive && allProducts?.some((product) => !product.active)
      ? ptBR.inventory.noActiveModels
      : ptBR.inventory.noModels;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-neutral-950">
            {ptBR.inventory.title}
          </h1>
          <p className="text-neutral-600">{ptBR.inventory.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={showInactive ? 'secondary' : 'outline'}>
            <Link
              aria-current={showInactive ? 'page' : undefined}
              href={showInactive ? '/estoque' : '/estoque?inativos=1'}
            >
              {showInactive
                ? ptBR.inventory.hideInactive
                : ptBR.inventory.showInactive}
            </Link>
          </Button>
          {canCreate ? (
            <Button asChild>
              <Link href="/estoque/novo">{ptBR.inventory.newModel}</Link>
            </Button>
          ) : null}
        </div>
      </header>

      {productsError || variantsError ? (
        <Card className="border-red-200 p-4 text-sm text-red-700">
          {ptBR.inventory.loadError}
        </Card>
      ) : null}

      {products.length === 0 ? (
        <Card className="p-8 text-center text-sm text-neutral-600">
          {noModelsMessage}
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {products.map((product) => {
            const variants = variantsByProduct.get(product.id) ?? [];

            return (
              <Card key={product.id} className="p-5">
                <Link
                  className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
                  href={`/estoque/${product.id}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-neutral-950">
                        {[product.brand, product.model, product.version]
                          .filter(Boolean)
                          .join(' ')}
                      </h2>
                      {product.year ? (
                        <p className="text-sm text-neutral-600">
                          {ptBR.inventory.yearLabel} {product.year}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!product.active ? (
                        <Badge variant="outline">
                          {ptBR.inventory.inactive}
                        </Badge>
                      ) : null}
                      <Badge variant="secondary">
                        {product.price === null
                          ? ptBR.inventory.noPrice
                          : formatCurrencyBRL(product.price)}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-neutral-600">
                    {totalUnits(variants)} {ptBR.inventory.colors.totalUnits}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {variantBadges(variants).map((badge) => (
                      <Badge
                        key={badge.label}
                        variant={
                          badge.tone === 'empty' ? 'secondary' : 'default'
                        }
                      >
                        {badge.label}
                      </Badge>
                    ))}
                  </div>
                </Link>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
