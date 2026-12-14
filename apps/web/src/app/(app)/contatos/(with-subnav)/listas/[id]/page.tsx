import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatPhoneBR } from '@zenthor/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SavedListActionsMenu } from '@/components/contacts/saved-list-actions-menu';
import { SavedListFilterEditor } from '@/components/contacts/saved-list-filter-editor';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tag } from '@/components/ui/tag';
import { getCurrentUser } from '@/lib/auth/current-user';
import { recoveryDateStatus } from '@/lib/contacts/dates';
import { productLabel } from '@/lib/inventory/product-label';
import { ptBR } from '@/lib/i18n/pt-BR';
import { savedListFiltersSchema } from '@/lib/lists/filters';
import { createClient } from '@/lib/supabase/server';

type SavedListPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const pageSize = 50;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pageNumber(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return 1;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function formatLostDate(value: string | null) {
  if (!value) return ptBR.contacts.unknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return ptBR.contacts.unknown;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function firstName(value: string | undefined) {
  return value?.trim().split(/\s+/)[0] || ptBR.contacts.unknown;
}

function contactName(contact: {
  name: string | null;
  phone_e164: string | null;
}) {
  return (
    contact.name ??
    (contact.phone_e164
      ? formatPhoneBR(contact.phone_e164)
      : ptBR.contacts.unknown)
  );
}

function recoveryLabel(value: string | null) {
  const status = recoveryDateStatus(value);
  switch (status.kind) {
    case 'overdue':
      return {
        label: ptBR.contacts.savedListPage.overdueRecovery(status.days),
        className: 'bg-alerta/8 text-alerta',
        tag: true,
      };
    case 'today':
      return {
        label: ptBR.contacts.savedListPage.recoveryToday,
        className: 'bg-faixa text-marinho',
        tag: true,
      };
    case 'future':
      return {
        label: ptBR.contacts.savedListPage.recoveryFuture(status.days),
        className: 'text-texto2',
        tag: false,
      };
    default:
      return {
        label: ptBR.contacts.unknown,
        className: 'text-texto2',
        tag: false,
      };
  }
}

function pageHref(listId: string, page: number) {
  return page > 1
    ? `/contatos/listas/${listId}?pagina=${page}`
    : `/contatos/listas/${listId}`;
}

export default async function SavedListPage({
  params,
  searchParams,
}: SavedListPageProps) {
  const [{ id }, rawSearchParams, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  if (!uuidPattern.test(id)) notFound();

  const supabase = await createClient();
  const { data: list, error: listError } = await supabase
    .from('saved_lists')
    .select('id, name, owner_id, shared, filters')
    .eq('id', id)
    .maybeSingle();
  if (listError || !list) notFound();

  const parsedFilters = savedListFiltersSchema.safeParse(list.filters);
  if (!parsedFilters.success) {
    return (
      <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
        {ptBR.contacts.savedListPage.loadError}
      </Card>
    );
  }

  const page = pageNumber(rawSearchParams.pagina);
  const [
    contactsResult,
    lostReasonsResult,
    stagesResult,
    profilesResult,
    detailsResult,
    productsResult,
    tagsResult,
  ] = await Promise.all([
    supabase
      .rpc(
        'list_contacts',
        { p_filters: parsedFilters.data },
        { count: 'exact' },
      )
      .range((page - 1) * pageSize, page * pageSize - 1),
    supabase.from('lost_reasons').select('id, label').order('position'),
    supabase.from('pipeline_stages').select('id, name').order('position'),
    supabase.from('profiles').select('id, full_name').order('full_name'),
    supabase
      .from('source_details')
      .select('id, label, source_type')
      .order('label'),
    supabase
      .from('products')
      .select('id, brand, model, version')
      .order('brand')
      .order('model'),
    supabase.from('tags').select('id, name').order('name'),
  ]);

  const contacts = contactsResult.data ?? [];
  const count = contactsResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const shown = Math.min(page * pageSize, count);
  const canEdit = list.owner_id === user.id;
  const labels = {
    lostReasons: Object.fromEntries(
      (lostReasonsResult.data ?? []).map(({ id: reasonId, label }) => [
        reasonId,
        label,
      ]),
    ),
    products: Object.fromEntries(
      (productsResult.data ?? []).map((product) => [
        product.id,
        productLabel(product),
      ]),
    ),
    sourceDetails: Object.fromEntries(
      (detailsResult.data ?? []).map(({ id: detailId, label }) => [
        detailId,
        label,
      ]),
    ),
    assignees: Object.fromEntries(
      (profilesResult.data ?? []).map(({ id: profileId, full_name }) => [
        profileId,
        full_name,
      ]),
    ),
    tags: Object.fromEntries(
      (tagsResult.data ?? []).map(({ id: tagId, name }) => [tagId, name]),
    ),
    stages: Object.fromEntries(
      (stagesResult.data ?? []).map(({ id: stageId, name }) => [stageId, name]),
    ),
  };
  const filterOptions = {
    lostReasons: (lostReasonsResult.data ?? []).map(({ id: value, label }) => ({
      value,
      label,
    })),
    products: (productsResult.data ?? []).map((product) => ({
      value: product.id,
      label: productLabel(product),
    })),
    sourceDetails: (detailsResult.data ?? []).map(
      ({ id: value, label, source_type: sourceType }) => ({
        value,
        label: `${ptBR.settings.sources.groups[sourceType]} · ${label}`,
      }),
    ),
    assignees: [
      { value: 'none', label: ptBR.contacts.filters.noAssignee },
      { value: 'ai', label: ptBR.contacts.filters.ai },
      ...(profilesResult.data ?? []).map(({ id: value, full_name }) => ({
        value,
        label: full_name,
      })),
    ],
    tags: (tagsResult.data ?? []).map(({ id: value, name }) => ({
      value,
      label: name,
    })),
    stages: [
      {
        value: 'none',
        label: ptBR.contacts.fields.outsidePipeline,
      },
      ...(stagesResult.data ?? []).map(({ id: value, name }) => ({
        value,
        label: name,
      })),
    ],
  };
  const hasLoadError = [
    contactsResult.error,
    lostReasonsResult.error,
    stagesResult.error,
    profilesResult.error,
    detailsResult.error,
    productsResult.error,
    tagsResult.error,
  ].some(Boolean);

  return (
    <div className="w-full min-w-0 space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-marinho">{list.name}</h1>
          <p className="text-[13px] text-texto2">
            {ptBR.contacts.savedListPage.dynamicDescription}{' '}
            {ptBR.contacts.savedListPage.contactCount(count)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user.permissions.includes('contacts.export') ? (
            <Button asChild variant="secondary">
              <Link href={`/contatos/listas/${id}/exportar`}>
                {ptBR.contacts.savedListPage.exportCsv}
              </Link>
            </Button>
          ) : null}
          {canEdit ? (
            <SavedListActionsMenu
              canShare={user.permissions.includes('contacts.view_all')}
              listId={id}
              name={list.name}
              shared={list.shared}
            />
          ) : null}
        </div>
      </header>

      {hasLoadError ? (
        <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
          {ptBR.contacts.savedListPage.loadError}
        </Card>
      ) : null}

      <SavedListFilterEditor
        canEdit={canEdit}
        filters={parsedFilters.data}
        labels={labels}
        listId={id}
        options={filterOptions}
      />

      <div className="overflow-hidden rounded-card border border-fio bg-branco">
        {contacts.length === 0 ? (
          <div className="flex min-h-40 items-center justify-center px-4 py-8 text-center">
            <p className="text-[13px] text-texto2">
              {ptBR.contacts.savedListPage.empty}
            </p>
          </div>
        ) : (
          <Table
            className="min-w-[860px]"
            containerClassName="rounded-none border-0 bg-branco"
          >
            <TableHeader>
              <TableRow className="h-9 hover:bg-fundo">
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.name}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.phone}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.city}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.model}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.lostDate}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.assignee}
                </TableHead>
                <TableHead className="whitespace-nowrap">
                  {ptBR.contacts.savedListPage.recovery}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((contact) => {
                const product = productsResult.data?.find(
                  ({ id: productId }) =>
                    productId === contact.model_interest_id,
                );
                const profile = profilesResult.data?.find(
                  ({ id: profileId }) => profileId === contact.assignee_user_id,
                );
                const assignee =
                  contact.assignee_kind === 'ai'
                    ? ptBR.contacts.filters.ai
                    : contact.assignee_kind === 'user' && profile
                      ? firstName(profile.full_name)
                      : ptBR.contacts.unknown;
                const recovery = recoveryLabel(contact.recovery_date);
                const name = contactName(contact);

                return (
                  <TableRow className="h-[41px]" key={contact.id}>
                    <TableCell className="max-w-[220px] whitespace-nowrap">
                      <Link
                        className="block max-w-[220px] truncate text-[14px] font-semibold text-marinho hover:underline"
                        href={`/contatos/${contact.id}`}
                        title={name}
                      >
                        {name}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {contact.phone_e164
                        ? formatPhoneBR(contact.phone_e164)
                        : ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell
                      className="max-w-[140px] truncate whitespace-nowrap"
                      title={contact.city ?? ptBR.contacts.unknown}
                    >
                      {contact.city ?? ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell className="max-w-[160px] whitespace-nowrap">
                      <span
                        className="block max-w-[160px] truncate"
                        title={product ? productLabel(product) : undefined}
                      >
                        {product
                          ? productLabel(product)
                          : ptBR.contacts.unknown}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatLostDate(contact.lost_at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {assignee}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {recovery.tag ? (
                        <Tag className={recovery.className}>
                          {recovery.label}
                        </Tag>
                      ) : (
                        <span className={recovery.className}>
                          {recovery.label}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <div className="flex flex-col gap-3 text-[13px] text-texto2 sm:flex-row sm:items-center sm:justify-between">
        <p>
          {ptBR.contacts.savedListPage.pagination
            .replace('{shown}', String(shown))
            .replace('{total}', String(count))}
        </p>
        <div className="flex items-center gap-2">
          <span>
            {ptBR.contacts.pagination.page} {page} {ptBR.contacts.pagination.of}{' '}
            {totalPages}
          </span>
          <Button
            aria-label={ptBR.contacts.pagination.previousPage}
            asChild={page > 1}
            disabled={page <= 1}
            size="icon"
            variant="secondary"
          >
            {page > 1 ? (
              <Link href={pageHref(id, page - 1)}>
                <ChevronLeft aria-hidden="true" size={16} />
              </Link>
            ) : (
              <span>
                <ChevronLeft aria-hidden="true" size={16} />
              </span>
            )}
          </Button>
          <Button
            aria-label={ptBR.contacts.pagination.nextPage}
            asChild={page < totalPages}
            disabled={page >= totalPages}
            size="icon"
            variant="secondary"
          >
            {page < totalPages ? (
              <Link href={pageHref(id, page + 1)}>
                <ChevronRight aria-hidden="true" size={16} />
              </Link>
            ) : (
              <span>
                <ChevronRight aria-hidden="true" size={16} />
              </span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
