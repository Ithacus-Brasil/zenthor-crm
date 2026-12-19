import { formatDateTimeBR } from '@zenthor/core';
import { History } from 'lucide-react';
import { redirect } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/ui/empty-state';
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
    <div className="w-full">
      <PageHeader
        breadcrumbs={[
          { href: '/estoque', label: ptBR.inventory.title },
          { label: ptBR.inventory.history.title },
        ]}
        title={ptBR.inventory.history.title}
      />

      {hasError ? (
        <p
          aria-live="polite"
          className="rounded-card border border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta"
        >
          {ptBR.inventory.history.loadError}
        </p>
      ) : movements.length === 0 ? (
        <div className="rounded-card border border-fio bg-branco">
          <EmptyState
            description={ptBR.inventory.history.emptyDescription}
            icon={History}
            title={ptBR.inventory.history.emptyTitle}
          />
        </div>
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
