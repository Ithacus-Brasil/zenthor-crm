import Link from 'next/link';
import { formatDateTimeBR } from '@zenthor/core';
import { redirect } from 'next/navigation';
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
  canViewStockHistory,
  movementReasonLabel,
} from '@/lib/inventory/helpers';
import { createClient } from '@/lib/supabase/server';
import { chunk } from '@/lib/utils';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function StockHistoryPage() {
  const user = await getCurrentUser();

  if (!canViewStockHistory(user.permissions)) {
    redirect('/estoque');
  }

  const supabase = await createClient();
  const { data: variants, error: variantsError } = await supabase
    .from('product_variants')
    .select('id, product_id, color');
  const variantRows = variants ?? [];
  const variantIds = variantRows.map((variant) => variant.id);
  const productIds = [
    ...new Set(variantRows.map((variant) => variant.product_id)),
  ];
  const [productResults, movementResults] = await Promise.all([
    Promise.all(
      chunk(productIds, 100).map((ids) =>
        supabase.from('products').select('id, model, version').in('id', ids),
      ),
    ),
    Promise.all(
      chunk(variantIds, 100).map((ids) =>
        supabase
          .from('stock_movements')
          .select(
            'id, variant_id, before, after, delta, reason, note, actor_id, created_at',
          )
          .in('variant_id', ids)
          .order('created_at', { ascending: false })
          .limit(100),
      ),
    ),
  ]);
  const products = productResults.flatMap(({ data }) => data ?? []);
  const movements = movementResults
    .flatMap(({ data }) => data ?? [])
    .sort((left, right) => right.created_at.localeCompare(left.created_at))
    .slice(0, 100);
  const productsError = productResults.some(({ error }) => Boolean(error));
  const actorIds = [
    ...new Set(
      movements.flatMap((movement) =>
        movement.actor_id ? [movement.actor_id] : [],
      ),
    ),
  ];
  const { data: profiles, error: profilesError } =
    actorIds.length > 0
      ? await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', actorIds)
      : { data: [], error: null };
  const variantById = new Map(
    variantRows.map((variant) => [variant.id, variant] as const),
  );
  const productById = new Map(
    (products ?? []).map((product) => [product.id, product] as const),
  );
  const actorNameById = new Map(
    (profiles ?? []).map((profile) => [profile.id, profile.full_name] as const),
  );
  const hasError = Boolean(
    variantsError ||
    productsError ||
    movementResults.some(({ error }) => Boolean(error)) ||
    profilesError,
  );

  return (
    <div className="w-full space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-page-title text-marinho">
          {ptBR.inventory.history.title}
        </h1>
        <Button asChild variant="secondary">
          <Link href="/estoque">{ptBR.inventory.history.backToInventory}</Link>
        </Button>
      </header>

      {hasError ? (
        <p
          aria-live="polite"
          className="rounded-card border border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta"
        >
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
              <TableHead>{ptBR.inventory.history.model}</TableHead>
              <TableHead>{ptBR.inventory.history.color}</TableHead>
              <TableHead>{ptBR.inventory.history.before}</TableHead>
              <TableHead>{ptBR.inventory.history.after}</TableHead>
              <TableHead>{ptBR.inventory.history.reason}</TableHead>
              <TableHead>{ptBR.inventory.history.user}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((movement) => {
              const variant = variantById.get(movement.variant_id);
              const product = variant
                ? productById.get(variant.product_id)
                : null;
              const actorName = movement.actor_id
                ? actorNameById.get(movement.actor_id)
                : null;

              return (
                <TableRow key={movement.id}>
                  <TableCell>{formatDateTimeBR(movement.created_at)}</TableCell>
                  <TableCell>
                    {product
                      ? [product.model, product.version]
                          .filter(Boolean)
                          .join(' ')
                      : ptBR.inventory.history.unknownColor}
                  </TableCell>
                  <TableCell>
                    {variant?.color ?? ptBR.inventory.history.unknownColor}
                  </TableCell>
                  <TableCell>{movement.before}</TableCell>
                  <TableCell>{movement.after}</TableCell>
                  <TableCell>
                    {movement.note?.trim() ||
                      movementReasonLabel(movement.reason)}
                  </TableCell>
                  <TableCell>
                    {actorName || ptBR.inventory.history.system}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
