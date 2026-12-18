import Link from 'next/link';
import { formatDateTimeBR } from '@zenthor/core';
import type { Tables } from '@zenthor/db';
import { notFound } from 'next/navigation';
import {
  ProductDetails,
  type InventoryMovementSummary,
} from '@/components/inventory/product-details';
import { FlashToast } from '@/components/app/flash-toast';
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
import {
  groupMedia,
  type InventoryMedia,
  type MediaGroup,
} from '@/lib/inventory/media';
import {
  canViewStockHistory,
  movementReasonLabel,
} from '@/lib/inventory/helpers';
import { getSignedMediaUrls } from '@/lib/inventory/media-server';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';
import { chunk } from '@/lib/utils';

type ProductPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type StockMovement = Pick<
  Tables<'stock_movements'>,
  | 'id'
  | 'variant_id'
  | 'before'
  | 'after'
  | 'reason'
  | 'note'
  | 'actor_id'
  | 'created_at'
>;

function ProductHistoryView({
  historyError,
  modelName,
  movements,
  productId,
}: {
  historyError: boolean;
  modelName: string;
  movements: InventoryMovementSummary[];
  productId: string;
}) {
  return (
    <div className="w-full space-y-6">
      <nav
        aria-label={ptBR.inventory.breadcrumb}
        className="flex items-center gap-2 text-size-label text-texto2"
      >
        <Link className="hover:text-marinho hover:underline" href="/estoque">
          {ptBR.inventory.title}
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          className="hover:text-marinho hover:underline"
          href={`/estoque/${productId}`}
        >
          {modelName}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{ptBR.inventory.history.title}</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-page-title text-marinho">
          {ptBR.inventory.history.title}
        </h1>
        <Button asChild variant="secondary">
          <Link href={`/estoque/${productId}`}>
            {ptBR.inventory.history.backToModel}
          </Link>
        </Button>
      </header>

      {historyError ? (
        <p className="rounded-card border border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
          {ptBR.inventory.history.loadError}
        </p>
      ) : movements.length === 0 ? (
        <p className="rounded-card border border-fio bg-branco p-6 text-sm text-texto2">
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
              <TableHead>{ptBR.inventory.history.reason}</TableHead>
              <TableHead>{ptBR.inventory.history.user}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((movement) => (
              <TableRow key={movement.id}>
                <TableCell>{formatDateTimeBR(movement.createdAt)}</TableCell>
                <TableCell>{movement.color}</TableCell>
                <TableCell>{movement.before}</TableCell>
                <TableCell>{movement.after}</TableCell>
                <TableCell>
                  {movement.note?.trim() ||
                    movementReasonLabel(movement.reason)}
                </TableCell>
                <TableCell>
                  {movement.actorName || ptBR.inventory.history.system}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export default async function InventoryModelPage({
  params,
  searchParams,
}: ProductPageProps) {
  const [{ id }, query, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  const supabase = await createClient();
  const [{ data: product }, { data: variants, error: variantsResultError }] =
    await Promise.all([
      supabase.from('products').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('product_variants')
        .select('*')
        .eq('product_id', id)
        .order('created_at')
        .order('id'),
    ]);

  if (!product) {
    notFound();
  }

  const variantRows = variants ?? [];
  const variantIds = variantRows.map((variant) => variant.id);
  const editable = canViewStockHistory(user.permissions);
  const canEditPrice = user.permissions.includes('prices.edit');
  let mediaRows: InventoryMedia[] = [];
  let mediaError = false;
  let signedMedia: InventoryMedia[] = [];

  {
    const mediaResult = await supabase
      .from('product_media')
      .select('*')
      .eq('product_id', id)
      .order('position')
      .order('created_at')
      .order('id');

    mediaRows = (mediaResult.data ?? []) as InventoryMedia[];
    mediaError = Boolean(mediaResult.error);

    if (mediaRows.length > 0 && !mediaError) {
      try {
        const signedUrls = await getSignedMediaUrls(
          supabase,
          mediaRows.map(({ id, storage_path }) => ({ id, storage_path })),
        );
        signedMedia = mediaRows.flatMap((item) => {
          const signedUrl = signedUrls.get(item.id);
          return signedUrl ? [{ ...item, signedUrl }] : [];
        });
      } catch {
        mediaError = true;
      }
    }
  }

  let movementRows: StockMovement[] = [];
  let historyError = false;

  if (editable && variantIds.length > 0) {
    const results = await Promise.all(
      chunk(variantIds, 100).map((ids) =>
        supabase
          .from('stock_movements')
          .select(
            'id, variant_id, before, after, reason, note, actor_id, created_at',
          )
          .in('variant_id', ids)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(100),
      ),
    );

    movementRows = results
      .flatMap(({ data }) => data ?? [])
      .sort(
        (left, right) =>
          right.created_at.localeCompare(left.created_at) || right.id - left.id,
      )
      .slice(0, 100);
    historyError = results.some(({ error }) => Boolean(error));
  }

  const actorIds = [
    ...new Set(
      movementRows.flatMap((movement) =>
        movement.actor_id ? [movement.actor_id] : [],
      ),
    ),
  ];
  let actorNameById = new Map<string, string>();

  if (actorIds.length > 0) {
    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', actorIds);

    historyError ||= Boolean(error);
    actorNameById = new Map(
      (profiles ?? []).map(
        (profile) => [profile.id, profile.full_name] as const,
      ),
    );
  }

  const variantById = new Map(
    variantRows.map((variant) => [variant.id, variant] as const),
  );
  const movementSummaries: InventoryMovementSummary[] = movementRows.map(
    (movement) => {
      const actorName = movement.actor_id
        ? (actorNameById.get(movement.actor_id)?.trim().split(/\s+/)[0] ?? null)
        : null;

      return {
        actorName,
        after: movement.after,
        before: movement.before,
        color:
          variantById.get(movement.variant_id)?.color ??
          ptBR.inventory.history.unknownColor,
        createdAt: movement.created_at,
        id: movement.id,
        note: movement.note,
        reason: movement.reason,
        variantId: movement.variant_id,
      };
    },
  );
  const groups: MediaGroup[] = groupMedia(
    signedMedia,
    variantRows.map(({ id: variantId, color, color_hex, quantity }) => ({
      id: variantId,
      color,
      color_hex,
      quantity,
    })),
  );
  const modelName = [product.model, product.version].filter(Boolean).join(' ');

  if (query.tab === 'historico' && editable) {
    return (
      <ProductHistoryView
        historyError={historyError}
        modelName={modelName}
        movements={movementSummaries}
        productId={id}
      />
    );
  }

  return (
    <>
      <FlashToast messages={{ criado: ptBR.inventory.created }} />
      <ProductDetails
        key={product.id}
        canEditPrice={canEditPrice}
        editable={editable}
        historyError={historyError}
        mediaError={mediaError}
        mediaGroups={groups}
        movements={movementSummaries}
        product={product}
        variantsError={Boolean(variantsResultError)}
        variants={variantRows}
      />
    </>
  );
}
