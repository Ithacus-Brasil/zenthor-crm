import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Box, Image as ImageIcon, SearchX } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { BackInStockWaitingStrip } from '@/components/inventory/back-in-stock-waiting-strip';
import { StockList } from '@/components/inventory/stock-list';
import type { StockStatus } from '@/components/inventory/stock-list';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { NavTabs } from '@/components/ui/nav-tabs';
import { Tag } from '@/components/ui/tag';
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  buildInventoryCardMetadata,
  buildInventorySummary,
  canViewStockHistory,
  formatInventoryPhotoCount,
  totalUnits,
} from '@/lib/inventory/helpers';
import { getSignedMediaUrls } from '@/lib/inventory/media-server';
import { createClient } from '@/lib/supabase/server';
import { chunk } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { BackInStockWaitingVariant } from '@/lib/inventory/back-in-stock-waiting';

type StockPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type StockVariant = {
  color: string;
  color_hex: string | null;
  created_at: string;
  id: string;
  product_id: string;
  quantity: number;
};

export default async function StockPage({ searchParams }: StockPageProps) {
  const [{ status, inativos }, user] = await Promise.all([
    searchParams,
    getCurrentUser(),
  ]);
  const statusValue = Array.isArray(status) ? status[0] : status;
  const legacyInactive = Array.isArray(inativos) ? inativos[0] : inativos;
  const stockStatus: StockStatus =
    statusValue === 'ativos' ||
    statusValue === 'inativos' ||
    statusValue === 'todos'
      ? statusValue
      : legacyInactive === '1'
        ? 'todos'
        : 'ativos';
  const supabase = await createClient();
  const { data: allProducts, error: productsError } = await supabase
    .from('products')
    .select(
      'id, model, version, range_km, battery_type, battery_removable, active, position',
    )
    .order('position')
    .order('model');
  const products = (allProducts ?? []).filter((product) => {
    if (stockStatus === 'todos') return true;
    return stockStatus === 'ativos' ? product.active : !product.active;
  });
  const productIds = products.map((product) => product.id);
  const allProductIds = (allProducts ?? []).map((product) => product.id);
  const variantsByProduct = new Map<string, StockVariant[]>();
  const stockVariants: StockVariant[] = [];
  const mediaByVariant = new Map<
    string,
    { id: string; storage_path: string }[]
  >();
  const photoCounts = new Map<string, number>();
  const coverMediaByProduct = new Map<
    string,
    { id: string; storage_path: string }
  >();
  const coverUrlByProduct = new Map<string, string>();
  let variantsError = false;
  let mediaError = false;
  let backInStockError = false;

  if (allProductIds.length > 0) {
    const results = await Promise.all(
      chunk(allProductIds, 100).map((ids) =>
        supabase
          .from('product_variants')
          .select('id, product_id, color, color_hex, quantity, created_at')
          .in('product_id', ids)
          .order('created_at')
          .order('id'),
      ),
    );

    variantsError = results.some(({ error }) => Boolean(error));
    const variants = results
      .flatMap(({ data }) => data ?? [])
      .sort(
        (left, right) =>
          left.created_at.localeCompare(right.created_at) ||
          left.id.localeCompare(right.id),
      );
    for (const variant of variants) {
      stockVariants.push(variant);
      const current = variantsByProduct.get(variant.product_id) ?? [];
      current.push(variant);
      variantsByProduct.set(variant.product_id, current);
    }
  }

  if (productIds.length > 0) {
    const results = await Promise.all(
      chunk(productIds, 100).map((ids) =>
        supabase
          .from('product_media')
          .select(
            'id, product_id, variant_id, storage_path, position, created_at',
          )
          .in('product_id', ids)
          .eq('kind', 'image')
          .order('position')
          .order('created_at')
          .order('id'),
      ),
    );
    const media = results
      .flatMap(({ data }) => data ?? [])
      .sort(
        (left, right) =>
          left.position - right.position ||
          left.created_at.localeCompare(right.created_at) ||
          left.id.localeCompare(right.id),
      );

    mediaError = results.some(({ error }) => Boolean(error));

    for (const item of media ?? []) {
      photoCounts.set(
        item.product_id,
        (photoCounts.get(item.product_id) ?? 0) + 1,
      );

      if (item.variant_id) {
        const current = mediaByVariant.get(item.variant_id) ?? [];
        current.push({ id: item.id, storage_path: item.storage_path });
        mediaByVariant.set(item.variant_id, current);
      }
    }

    for (const product of products) {
      const firstPhoto = (variantsByProduct.get(product.id) ?? [])
        .flatMap((variant) => mediaByVariant.get(variant.id)?.slice(0, 1) ?? [])
        .at(0);

      if (firstPhoto) {
        coverMediaByProduct.set(product.id, firstPhoto);
      }
    }

    try {
      const signedUrls = await getSignedMediaUrls(supabase, [
        ...coverMediaByProduct.values(),
      ]);

      for (const [productId, media] of coverMediaByProduct) {
        const signedUrl = signedUrls.get(media.id);

        if (signedUrl) {
          coverUrlByProduct.set(productId, signedUrl);
        }
      }
    } catch {
      mediaError = true;
    }
  }

  const backInStockWaiting: BackInStockWaitingVariant[] = [];
  if (stockVariants.length > 0) {
    const { data: lostStage, error: lostStageError } = await supabase
      .from('pipeline_stages')
      .select('id')
      .eq('system_kind', 'lost')
      .maybeSingle();
    backInStockError = Boolean(lostStageError);
    if (lostStage) {
      const { data: waitingContacts, error: waitingError } = await supabase
        .from('contacts')
        .select('lost_variant_id')
        .eq('stage_id', lostStage.id)
        .eq('lost_back_in_stock_alert', true)
        .eq('opt_out', false)
        .not('lost_variant_id', 'is', null);
      backInStockError = backInStockError || Boolean(waitingError);

      if (!waitingError) {
        const variantById = new Map(
          stockVariants.map((variant) => [variant.id, variant]),
        );
        const productById = new Map(
          (allProducts ?? []).map((product) => [product.id, product]),
        );
        const counts = new Map<string, number>();
        for (const contact of waitingContacts ?? []) {
          if (!contact.lost_variant_id) continue;
          const variant = variantById.get(contact.lost_variant_id);
          if (!variant || variant.quantity !== 0) continue;
          counts.set(variant.id, (counts.get(variant.id) ?? 0) + 1);
        }
        for (const variant of stockVariants) {
          const count = counts.get(variant.id) ?? 0;
          const product = productById.get(variant.product_id);
          if (count === 0 || !product) continue;
          backInStockWaiting.push({
            model: [product.model, product.version].filter(Boolean).join(' '),
            color: variant.color,
            count,
          });
        }
      }
    }
  }

  const summary = buildInventorySummary(
    products.map((product) => ({
      variants: variantsByProduct.get(product.id) ?? [],
    })),
  );
  const canManageInventory = user.permissions.includes('inventory.edit');
  const canViewHistory = canViewStockHistory(user.permissions);
  const hasModels = (allProducts?.length ?? 0) > 0;

  return (
    <div className="w-full">
      <PageHeader
        actions={
          <>
            {canViewHistory ? (
              <Button asChild variant="secondary">
                <Link href="/estoque/historico">
                  {ptBR.inventory.historyLink}
                </Link>
              </Button>
            ) : null}
            {canManageInventory ? (
              <Button asChild variant="primary">
                <Link href="/estoque/novo">{ptBR.inventory.newModel}</Link>
              </Button>
            ) : null}
          </>
        }
        title={ptBR.inventory.title}
      />
      <NavTabs
        aria-label={ptBR.inventory.modelsTab}
        items={[
          {
            href: '/estoque',
            label: ptBR.inventory.modelsTab,
            active: true,
          },
          {
            href: '/estoque/arquivos',
            label: ptBR.inventory.savedFiles.tab,
            active: false,
          },
        ]}
      />

      <div className="mt-4">
        <StockList
          emptyState={
            productsError ? null : (
              <div className="rounded-card border border-fio bg-branco">
                {stockStatus === 'inativos' ? (
                  <EmptyState
                    description={
                      ptBR.inventory.emptyStates.noInactiveModelsDescription
                    }
                    icon={SearchX}
                    title={ptBR.inventory.emptyStates.noInactiveModelsTitle}
                  />
                ) : (
                  <EmptyState
                    action={
                      hasModels ? (
                        <Button asChild variant="secondary">
                          <Link href="/estoque?status=todos">
                            {ptBR.inventory.emptyStates.clearFilters}
                          </Link>
                        </Button>
                      ) : canManageInventory ? (
                        <Button asChild>
                          <Link href="/estoque/novo">
                            {ptBR.inventory.newModel}
                          </Link>
                        </Button>
                      ) : null
                    }
                    description={
                      hasModels
                        ? ptBR.inventory.emptyStates.noResultsDescription
                        : ptBR.inventory.emptyStates.noModelsDescription
                    }
                    icon={hasModels ? SearchX : Box}
                    title={
                      hasModels
                        ? ptBR.inventory.emptyStates.noResultsTitle
                        : ptBR.inventory.emptyStates.noModelsTitle
                    }
                  />
                )}
              </div>
            )
          }
          error={
            productsError || variantsError || mediaError || backInStockError ? (
              <Card className="border-alerta-borda bg-alerta-fundo p-4 text-body text-alerta">
                {ptBR.inventory.loadError}
              </Card>
            ) : null
          }
          hasResults={products.length > 0}
          status={stockStatus}
          summary={
            <p className="text-label text-texto2">
              <span className="font-semibold text-marinho">
                {summary.models}
              </span>{' '}
              {ptBR.inventory.summary.models}
              <span className="mx-2 text-fio">·</span>
              <span className="font-semibold text-marinho">
                {summary.units}
              </span>{' '}
              {ptBR.inventory.summary.units}
              <span className="mx-2 text-fio">·</span>
              <span className="font-semibold text-marinho">
                {summary.emptyColors}
              </span>{' '}
              {ptBR.inventory.summary.emptyColors}
            </p>
          }
        >
          {products.map((product) => {
            const variants = variantsByProduct.get(product.id) ?? [];
            const metadata = buildInventoryCardMetadata(product);

            return (
              <Card
                key={product.id}
                className={`overflow-hidden rounded-card border-fio bg-branco p-0 ${
                  product.active ? '' : 'opacity-60'
                }`}
              >
                <Link
                  aria-label={`${ptBR.inventory.openModel} ${product.model}`}
                  className="block bg-fundo outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                  href={`/estoque/${product.id}`}
                >
                  <div className="relative h-card-media w-full">
                    {coverUrlByProduct.get(product.id) ? (
                      <Image
                        alt={product.model}
                        className="h-full w-full object-cover"
                        fill
                        sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
                        src={coverUrlByProduct.get(product.id) ?? ''}
                        unoptimized
                      />
                    ) : (
                      <ImageIcon
                        aria-hidden="true"
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-texto2"
                        size={32}
                        strokeWidth={2}
                      />
                    )}
                  </div>
                </Link>
                <div className="space-y-3 px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h2 className="text-card-title text-marinho">
                        {[product.model, product.version]
                          .filter(Boolean)
                          .join(' ')}
                      </h2>
                      {!product.active ? (
                        <Tag>{ptBR.inventory.inactive}</Tag>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-card-label text-marinho">
                      {totalUnits(variants)} {ptBR.inventory.summary.units}
                    </span>
                  </div>

                  {metadata ? <p className="text-meta">{metadata}</p> : null}

                  <div className="divide-y divide-fio border-y border-fio">
                    {variants.length > 0 ? (
                      variants.map((variant) => (
                        <div
                          key={variant.id}
                          className="flex items-center justify-between gap-3 py-2"
                        >
                          <span className="text-card-body text-marinho">
                            {variant.color}
                          </span>
                          {variant.quantity === 0 ? (
                            <Tag className="bg-alerta-fundo text-alerta">
                              {ptBR.inventory.media.outOfStock}
                            </Tag>
                          ) : (
                            <span className="text-card-label text-marinho">
                              {variant.quantity}
                            </span>
                          )}
                        </div>
                      ))
                    ) : (
                      <p className="py-2 text-meta">
                        {ptBR.inventory.noColors}
                      </p>
                    )}
                  </div>

                  <footer className="flex items-center justify-between gap-3">
                    <span className="text-meta">
                      {formatInventoryPhotoCount(
                        photoCounts.get(product.id) ?? 0,
                      )}
                    </span>
                    <Link
                      className="inline-flex items-center gap-1 text-card-label text-marinho hover:underline"
                      href={`/estoque/${product.id}`}
                    >
                      {ptBR.inventory.openModel}
                      <ArrowRight
                        aria-hidden="true"
                        size={14}
                        strokeWidth={2}
                      />
                    </Link>
                  </footer>
                </div>
              </Card>
            );
          })}
        </StockList>
      </div>
      <div className="mt-4">
        <BackInStockWaitingStrip variants={backInStockWaiting} />
      </div>
    </div>
  );
}
