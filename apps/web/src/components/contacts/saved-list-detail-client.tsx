'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ComponentProps } from 'react';
import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { ListFilter } from 'lucide-react';
import { SavedListActionsMenu } from '@/components/contacts/saved-list-actions-menu';
import { ExportCsvButton } from '@/components/contacts/export-csv-button';
import { PageHeader } from '@/components/app/page-header';
import {
  AssistedSendDialog,
  type AssistedSendTemplateOption,
} from '@/components/contacts/assisted-send-dialog';
import { SavedListFilterEditor } from '@/components/contacts/saved-list-filter-editor';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DemoBadge } from '@/components/ui/demo-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { LinkRow } from '@/components/ui/link-row';
import { TablePagination } from '@/components/ui/table-pagination';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tag } from '@/components/ui/tag';
import type { Database } from '@zenthor/db';
import { recoveryDateStatus } from '@/lib/contacts/dates';
import { productLabel } from '@/lib/inventory/product-label';
import { ptBR } from '@/lib/i18n/pt-BR';
import type {
  SavedListFilterLabels,
  SavedListFilters,
} from '@/lib/lists/filters';

type SavedListContact =
  Database['public']['Functions']['list_contacts']['Returns'][number];
type SavedListFilterOptions = ComponentProps<
  typeof SavedListFilterEditor
>['options'];
type SavedListProduct = {
  id: string;
  brand: string;
  model: string;
  version: string | null;
};
type SavedListProfile = { id: string; full_name: string };

type SavedListDetailClientProps = {
  canEdit: boolean;
  canExport: boolean;
  canShare: boolean;
  contacts: SavedListContact[];
  count: number;
  filterOptions: SavedListFilterOptions;
  filters: SavedListFilters;
  hasLoadError: boolean;
  labels: SavedListFilterLabels;
  listId: string;
  listName: string;
  ownerId: string;
  page: number;
  pageSize: number;
  profiles: SavedListProfile[];
  products: SavedListProduct[];
  shared: boolean;
  storeName: string | null;
  templates: AssistedSendTemplateOption[];
  totalPages: number;
};

function pageHref(listId: string, page: number) {
  return page > 1
    ? `/contatos/listas/${listId}?pagina=${page}`
    : `/contatos/listas/${listId}`;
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
  anonymized_at?: string | null;
}) {
  if (contact.anonymized_at) return ptBR.contacts.anonymize.label;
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

export function SavedListDetailClient({
  canEdit,
  canExport,
  canShare,
  contacts,
  count,
  filterOptions,
  filters,
  hasLoadError,
  labels,
  listId,
  listName,
  ownerId,
  page,
  pageSize,
  profiles,
  products,
  shared,
  storeName,
  templates,
  totalPages,
}: SavedListDetailClientProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const pageContactIds = useMemo(
    () => contacts.map(({ id }) => id),
    [contacts],
  );

  useEffect(() => {
    setSelectedIds([]);
  }, [page, pageContactIds]);

  const selectedOnPage = pageContactIds.filter((id) =>
    selectedIds.includes(id),
  );
  const allPageSelected =
    pageContactIds.length > 0 &&
    selectedOnPage.length === pageContactIds.length;
  const somePageSelected = selectedOnPage.length > 0 && !allPageSelected;
  const firstResult = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastResult = Math.min(page * pageSize, count);
  const showingLabel = ptBR.contacts.pagination.showing
    .replace('{start}', String(firstResult))
    .replace('{end}', String(lastResult))
    .replace('{total}', String(count));
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const profilesById = new Map(
    profiles.map((profile) => [profile.id, profile]),
  );

  function togglePageSelection() {
    setSelectedIds((current) =>
      allPageSelected
        ? current.filter((id) => !pageContactIds.includes(id))
        : Array.from(new Set([...current, ...pageContactIds])),
    );
  }

  function toggleContact(id: string, checked: boolean | 'indeterminate') {
    setSelectedIds((current) => {
      if (checked) return current.includes(id) ? current : [...current, id];
      return current.filter((selectedId) => selectedId !== id);
    });
  }

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        actions={
          <>
            {canExport ? (
              <ExportCsvButton
                disabledDescription={ptBR.contacts.exportEmptyTooltip}
                href={`/contatos/listas/${listId}/exportar`}
                label={ptBR.contacts.savedListPage.exportCsv}
                rowCount={count}
              />
            ) : null}
            <Button onClick={() => setDialogOpen(true)} type="button">
              {ptBR.contacts.assistedSend.trigger}
            </Button>
            {canEdit ? (
              <SavedListActionsMenu
                canShare={canShare}
                listId={listId}
                name={listName}
                shared={shared}
              />
            ) : null}
          </>
        }
        subtitle={`${ptBR.contacts.savedListPage.dynamicDescription} ${ptBR.contacts.savedListPage.contactCount(count)}`}
        title={listName}
      />

      {hasLoadError ? (
        <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
          {ptBR.contacts.savedListPage.loadError}
        </Card>
      ) : null}

      <SavedListFilterEditor
        canEdit={canEdit}
        filters={filters}
        labels={labels}
        listId={listId}
        options={filterOptions}
      />

      <div className="overflow-hidden rounded-card border border-fio bg-branco">
        {contacts.length === 0 ? (
          <EmptyState
            description={ptBR.contacts.savedListPage.empty}
            icon={ListFilter}
            title={ptBR.contacts.savedListPage.emptyTitle}
          />
        ) : (
          <Table
            className="table-fixed"
            containerClassName="rounded-none border-0 bg-branco"
          >
            <TableHeader className="[&_tr]:h-9">
              <TableRow>
                <TableHead className="h-9 w-11 pl-2 pr-1">
                  <Checkbox
                    aria-label={ptBR.contacts.assistedSend.selectPage}
                    checked={
                      allPageSelected
                        ? true
                        : somePageSelected
                          ? 'indeterminate'
                          : false
                    }
                    onCheckedChange={togglePageSelection}
                  />
                </TableHead>
                <TableHead className="h-9 w-1/5 truncate">
                  {ptBR.contacts.savedListPage.name}
                </TableHead>
                <TableHead className="h-9 w-32 truncate">
                  {ptBR.contacts.savedListPage.phone}
                </TableHead>
                <TableHead className="h-9 truncate">
                  {ptBR.contacts.savedListPage.city}
                </TableHead>
                <TableHead className="h-9 truncate">
                  {ptBR.contacts.savedListPage.model}
                </TableHead>
                <TableHead className="h-9 w-24 truncate">
                  {ptBR.contacts.savedListPage.lostDate}
                </TableHead>
                <TableHead className="h-9 truncate">
                  {ptBR.contacts.savedListPage.assignee}
                </TableHead>
                <TableHead className="h-9 w-32 truncate">
                  {ptBR.contacts.savedListPage.recovery}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((contact) => {
                const product = contact.model_interest_id
                  ? productsById.get(contact.model_interest_id)
                  : undefined;
                const profile = contact.assignee_user_id
                  ? profilesById.get(contact.assignee_user_id)
                  : undefined;
                const assignee =
                  contact.assignee_kind === 'ai'
                    ? ptBR.contacts.filters.ai
                    : contact.assignee_kind === 'user' && profile
                      ? firstName(profile.full_name)
                      : ptBR.contacts.unknown;
                const recovery = recoveryLabel(contact.recovery_date);
                const name = contactName(contact);

                return (
                  <LinkRow
                    aria-selected={selectedIds.includes(contact.id)}
                    data-state={
                      selectedIds.includes(contact.id) ? 'selected' : undefined
                    }
                    className="h-11"
                    href={`/contatos/${contact.id}`}
                    key={contact.id}
                  >
                    <TableCell className="py-1.5 pl-2 pr-1">
                      <Checkbox
                        aria-label={ptBR.contacts.assistedSend.selectContact(
                          name,
                        )}
                        checked={selectedIds.includes(contact.id)}
                        onCheckedChange={(checked) =>
                          toggleContact(contact.id, checked)
                        }
                      />
                    </TableCell>
                    <TableCell className="truncate">
                      <Link
                        className="flex min-w-0 items-center gap-2 font-semibold text-marinho hover:underline"
                        href={`/contatos/${contact.id}`}
                        title={name}
                      >
                        <span className="truncate">{name}</span>
                        {contact.is_demo ? <DemoBadge /> : null}
                      </Link>
                    </TableCell>
                    <TableCell
                      className="truncate"
                      title={
                        contact.phone_e164
                          ? formatPhoneBR(contact.phone_e164)
                          : ptBR.contacts.unknown
                      }
                    >
                      {contact.phone_e164
                        ? formatPhoneBR(contact.phone_e164)
                        : ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell
                      className="truncate"
                      title={contact.city ?? ptBR.contacts.unknown}
                    >
                      {contact.city ?? ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell className="truncate">
                      <span
                        className="block truncate"
                        title={product ? productLabel(product) : undefined}
                      >
                        {product
                          ? productLabel(product)
                          : ptBR.contacts.unknown}
                      </span>
                    </TableCell>
                    <TableCell className="truncate">
                      {formatLostDate(contact.lost_at)}
                    </TableCell>
                    <TableCell className="truncate" title={assignee}>
                      {assignee}
                    </TableCell>
                    <TableCell className="truncate" title={recovery.label}>
                      {recovery.tag ? (
                        <Tag
                          className={`max-w-full truncate ${recovery.className}`}
                        >
                          {recovery.label}
                        </Tag>
                      ) : (
                        <span className={recovery.className}>
                          {recovery.label}
                        </span>
                      )}
                    </TableCell>
                  </LinkRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination
          nextHref={pageHref(listId, Math.min(totalPages, page + 1))}
          page={page}
          previousHref={pageHref(listId, Math.max(1, page - 1))}
          showingLabel={showingLabel}
          totalPages={totalPages}
        />
      </div>

      {selectedIds.length > 0 ? (
        <p
          className="text-section-subtitle font-medium text-marinho"
          role="status"
        >
          {ptBR.contacts.assistedSend.selectedCount(selectedIds.length)}
        </p>
      ) : null}
      <p className="text-meta leading-5">
        {ptBR.contacts.assistedSend.tableNote}
      </p>

      <AssistedSendDialog
        contactIds={selectedIds.length > 0 ? selectedIds : undefined}
        listCount={count}
        listId={listId}
        ownerId={ownerId}
        onOpenChange={setDialogOpen}
        open={dialogOpen}
        storeName={storeName}
        templates={templates}
      />
    </div>
  );
}
