'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ComponentProps } from 'react';
import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SavedListActionsMenu } from '@/components/contacts/saved-list-actions-menu';
import {
  AssistedSendDialog,
  type AssistedSendTemplateOption,
} from '@/components/contacts/assisted-send-dialog';
import { SavedListFilterEditor } from '@/components/contacts/saved-list-filter-editor';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip } from '@/components/ui/tooltip';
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
  profiles: SavedListProfile[];
  products: SavedListProduct[];
  shared: boolean;
  shown: number;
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
  profiles,
  products,
  shared,
  shown,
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
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-marinho">{listName}</h1>
          <p className="text-[13px] text-texto2">
            {ptBR.contacts.savedListPage.dynamicDescription}{' '}
            {ptBR.contacts.savedListPage.contactCount(count)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport ? (
            <Button asChild variant="secondary">
              <Link href={`/contatos/listas/${listId}/exportar`}>
                {ptBR.contacts.savedListPage.exportCsv}
              </Link>
            </Button>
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
        </div>
      </header>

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
          <div className="flex min-h-40 items-center justify-center px-4 py-8 text-center">
            <p className="text-[13px] text-texto2">
              {ptBR.contacts.savedListPage.empty}
            </p>
          </div>
        ) : (
          <Table
            className="min-w-[900px]"
            containerClassName="rounded-none border-0 bg-branco"
          >
            <TableHeader>
              <TableRow className="h-9 hover:bg-fundo">
                <TableHead className="w-10">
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
                  <TableRow className="h-[41px]" key={contact.id}>
                    <TableCell className="w-10">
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

      {selectedIds.length > 0 ? (
        <p className="text-[13px] font-medium text-marinho" role="status">
          {ptBR.contacts.assistedSend.selectedCount(selectedIds.length)}
        </p>
      ) : null}
      <p className="text-[12px] leading-5 text-texto2">
        {ptBR.contacts.assistedSend.tableNote}
      </p>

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
          {page > 1 ? (
            <Tooltip content={ptBR.contacts.pagination.previousPage}>
              <Button
                aria-label={ptBR.contacts.pagination.previousPage}
                asChild
                className="size-10 p-0"
                variant="secondary"
              >
                <Link href={pageHref(listId, page - 1)}>
                  <ChevronLeft aria-hidden="true" size={16} />
                </Link>
              </Button>
            </Tooltip>
          ) : (
            <Button
              aria-label={ptBR.contacts.pagination.previousPage}
              disabled
              iconOnly={ChevronLeft}
              variant="secondary"
            />
          )}
          {page < totalPages ? (
            <Tooltip content={ptBR.contacts.pagination.nextPage}>
              <Button
                aria-label={ptBR.contacts.pagination.nextPage}
                asChild
                className="size-10 p-0"
                variant="secondary"
              >
                <Link href={pageHref(listId, page + 1)}>
                  <ChevronRight aria-hidden="true" size={16} />
                </Link>
              </Button>
            </Tooltip>
          ) : (
            <Button
              aria-label={ptBR.contacts.pagination.nextPage}
              disabled
              iconOnly={ChevronRight}
              variant="secondary"
            />
          )}
        </div>
      </div>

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
