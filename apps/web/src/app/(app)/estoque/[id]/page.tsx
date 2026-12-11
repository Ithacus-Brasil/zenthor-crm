import Link from 'next/link';
import { formatDateTimeBR } from '@zenthor/core';
import type { Tables } from '@zenthor/db';
import { notFound } from 'next/navigation';
import { InventoryGallery } from '@/components/inventory/media-gallery';
import { ProductForm } from '@/components/inventory/product-form';
import { VariantList } from '@/components/inventory/variant-forms';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getCurrentUser } from '@/lib/auth/current-user';
import { movementReasonLabel } from '@/lib/inventory/helpers';
import {
  groupMedia,
  type InventoryMedia,
  type MediaGroup,
} from '@/lib/inventory/media';
import { getSignedMediaUrls } from '@/lib/inventory/media-server';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type ProductPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type InventoryTab = 'dados' | 'cores' | 'fotos' | 'historico';
type StockMovement = Pick<
  Tables<'stock_movements'>,
  | 'id'
  | 'variant_id'
  | 'before'
  | 'after'
  | 'delta'
  | 'reason'
  | 'actor_id'
  | 'created_at'
>;

export default async function ProductPage({
  params,
  searchParams,
}: ProductPageProps) {
  const [{ id }, { tab }, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  const supabase = await createClient();
  const [{ data: product }, { data: variants, error: variantsError }] =
    await Promise.all([
      supabase.from('products').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', id)
        .order('color'),
    ]);

  if (!product) {
    notFound();
  }

  const editable = user.permissions.includes('inventory.edit');
  const requestedTab =
    typeof tab === 'string' &&
    ['dados', 'cores', 'fotos', 'historico'].includes(tab)
      ? (tab as InventoryTab)
      : 'dados';
  const activeTab =
    requestedTab === 'historico' && !editable ? 'dados' : requestedTab;
  const productVariants = variants ?? [];
  let mediaGroups: MediaGroup[] = [];
  let mediaLoadError = Boolean(variantsError);
  let movements: StockMovement[] = [];
  let historyError = Boolean(variantsError);
  let actorNames = new Map<string, string>();

  if (activeTab === 'fotos') {
    const { data: mediaRows, error: mediaQueryError } = await supabase
      .from('product_media')
      .select('*')
      .eq('product_id', id)
      .order('position');

    mediaLoadError ||= Boolean(mediaQueryError);

    if (!mediaQueryError) {
      try {
        const rows = mediaRows ?? [];
        const signedUrls = await getSignedMediaUrls(
          supabase,
          rows.map((media) => media.storage_path),
        );
        const signedMedia: InventoryMedia[] = rows.flatMap((media) => {
          const signedUrl = signedUrls.get(media.storage_path);

          return signedUrl ? [{ ...media, signedUrl }] : [];
        });

        mediaGroups = groupMedia(signedMedia, productVariants);
      } catch {
        mediaLoadError = true;
      }
    }
  }

  if (activeTab === 'historico' && productVariants.length > 0) {
    const { data, error } = await supabase
      .from('stock_movements')
      .select(
        'id, variant_id, before, after, delta, reason, actor_id, created_at',
      )
      .in(
        'variant_id',
        productVariants.map((variant) => variant.id),
      )
      .order('created_at', { ascending: false })
      .limit(100);

    historyError ||= Boolean(error);
    movements = data ?? [];
    const actorIds = [
      ...new Set(
        movements.flatMap((movement) =>
          movement.actor_id ? [movement.actor_id] : [],
        ),
      ),
    ];

    if (actorIds.length > 0) {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', actorIds);

      historyError ||= Boolean(profilesError);
      actorNames = new Map(
        (profiles ?? []).map(
          (profile) => [profile.id, profile.full_name] as const,
        ),
      );
    }
  }

  const variantById = new Map(
    productVariants.map((variant) => [variant.id, variant] as const),
  );
  const tabs: { id: InventoryTab; label: string }[] = [
    { id: 'dados', label: ptBR.inventory.tabs.details },
    { id: 'cores', label: ptBR.inventory.tabs.colors },
    { id: 'fotos', label: ptBR.inventory.tabs.photos },
    ...(editable
      ? [{ id: 'historico' as const, label: ptBR.inventory.tabs.history }]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-4">
        <Button asChild variant="link">
          <Link href="/estoque">{ptBR.inventory.cancel}</Link>
        </Button>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold text-neutral-950">
              {[product.brand, product.model, product.version]
                .filter(Boolean)
                .join(' ')}
            </h1>
            {product.year ? (
              <p className="mt-1 text-neutral-600">
                {ptBR.inventory.yearLabel} {product.year}
              </p>
            ) : null}
          </div>
          {!product.active ? (
            <Badge variant="outline">{ptBR.inventory.inactive}</Badge>
          ) : null}
        </header>
      </div>

      <nav
        aria-label={ptBR.inventory.tabs.ariaLabel}
        className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3"
      >
        {tabs.map((item) => (
          <Button
            key={item.id}
            asChild
            variant={activeTab === item.id ? 'default' : 'ghost'}
          >
            <Link
              aria-current={activeTab === item.id ? 'page' : undefined}
              href={`/estoque/${id}?tab=${item.id}`}
            >
              {item.label}
            </Link>
          </Button>
        ))}
      </nav>

      {activeTab === 'dados' ? (
        <ProductForm
          canEditPrice={user.permissions.includes('prices.edit')}
          editable={editable}
          key={JSON.stringify(product)}
          product={product}
        />
      ) : null}

      {activeTab === 'cores' ? (
        variantsError ? (
          <p aria-live="polite" className="text-sm text-red-700">
            {ptBR.inventory.colors.error}
          </p>
        ) : (
          <VariantList
            editable={editable}
            productId={id}
            variants={productVariants}
          />
        )
      ) : null}

      {activeTab === 'fotos' ? (
        mediaLoadError ? (
          <p aria-live="polite" className="text-sm text-red-700">
            {ptBR.inventory.media.loadError}
          </p>
        ) : (
          <InventoryGallery
            editable={editable}
            groups={mediaGroups}
            productId={id}
          />
        )
      ) : null}

      {activeTab === 'historico' ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-neutral-950">
            {ptBR.inventory.history.title}
          </h2>
          {historyError ? (
            <p aria-live="polite" className="text-sm text-red-700">
              {ptBR.inventory.history.loadError}
            </p>
          ) : movements.length === 0 ? (
            <p className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
              {ptBR.inventory.history.noMovements}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{ptBR.inventory.history.date}</TableHead>
                  <TableHead>{ptBR.inventory.history.color}</TableHead>
                  <TableHead>{ptBR.inventory.history.before}</TableHead>
                  <TableHead>{ptBR.inventory.history.after}</TableHead>
                  <TableHead>{ptBR.inventory.history.variation}</TableHead>
                  <TableHead>{ptBR.inventory.history.reason}</TableHead>
                  <TableHead>{ptBR.inventory.history.user}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((movement) => {
                  const delta =
                    movement.delta ?? movement.after - movement.before;

                  return (
                    <TableRow key={movement.id}>
                      <TableCell>
                        {formatDateTimeBR(movement.created_at)}
                      </TableCell>
                      <TableCell>
                        {variantById.get(movement.variant_id)?.color ??
                          ptBR.inventory.history.unknownColor}
                      </TableCell>
                      <TableCell>{movement.before}</TableCell>
                      <TableCell>{movement.after}</TableCell>
                      <TableCell>
                        {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
                      </TableCell>
                      <TableCell>
                        {movementReasonLabel(movement.reason)}
                      </TableCell>
                      <TableCell>
                        {(movement.actor_id &&
                          actorNames.get(movement.actor_id)) ||
                          ptBR.inventory.history.system}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>
      ) : null}
    </div>
  );
}
