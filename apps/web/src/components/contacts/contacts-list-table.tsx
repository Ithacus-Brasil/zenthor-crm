'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Checkbox } from '@/components/ui/checkbox';
import { DemoBadge } from '@/components/ui/demo-badge';
import { LinkRow } from '@/components/ui/link-row';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TablePagination } from '@/components/ui/table-pagination';
import { Tag } from '@/components/ui/tag';
import { Button } from '@/components/ui/button';
import { ptBR } from '@/lib/i18n/pt-BR';

export type ContactsListTableRow = {
  assignee: string;
  city: string;
  id: string;
  isDemo?: boolean;
  lastInteraction: string;
  model: string;
  name: string;
  phone: string;
  source: string;
  sourceDetail?: string;
  stage: string;
  stageClass: string;
};

type ContactsListTableProps = {
  canExport: boolean;
  nextHref: string;
  page: number;
  previousHref: string;
  rows: ContactsListTableRow[];
  selectionKey: string;
  showingLabel: string;
  totalPages: number;
};

export function ContactsListTable({
  canExport,
  nextHref,
  page,
  previousHref,
  rows,
  selectionKey,
  showingLabel,
  totalPages,
}: ContactsListTableProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const pageIds = rows.map(({ id }) => id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.includes(id));
  const allPageSelected =
    pageIds.length > 0 && selectedOnPage.length === pageIds.length;
  const somePageSelected = selectedOnPage.length > 0 && !allPageSelected;

  useEffect(() => {
    setSelectedIds([]);
  }, [selectionKey]);

  function togglePageSelection() {
    setSelectedIds((current) =>
      allPageSelected
        ? current.filter((id) => !pageIds.includes(id))
        : Array.from(new Set([...current, ...pageIds])),
    );
  }

  function toggleContact(id: string, checked: boolean | 'indeterminate') {
    setSelectedIds((current) => {
      if (checked) return current.includes(id) ? current : [...current, id];
      return current.filter((selectedId) => selectedId !== id);
    });
  }

  const selectedExportParams = new URLSearchParams();
  selectedExportParams.set('ids', selectedIds.slice(0, 500).join(','));
  const selectedExportHref = `/contatos/exportar?${selectedExportParams.toString()}`;

  return (
    <div className="min-w-0 space-y-2">
      {selectedIds.length > 0 ? (
        <div className="flex h-12 items-center gap-3 rounded-card border border-fio bg-branco px-3">
          <p className="text-body font-medium text-marinho" role="status">
            {ptBR.contacts.selection.selectedCount(selectedIds.length)}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Button
              onClick={() => setSelectedIds([])}
              size="sm"
              type="button"
              variant="ghost"
            >
              {ptBR.contacts.selection.clear}
            </Button>
            {canExport ? (
              <Button asChild size="sm" variant="secondary">
                <Link href={selectedExportHref}>
                  {ptBR.contacts.selection.export}
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-card border border-fio bg-branco">
        <Table
          className="table-fixed"
          containerClassName="rounded-none border-0 bg-branco"
        >
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 px-1">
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
              <TableHead className="w-36 truncate">
                {ptBR.contacts.fields.name}
              </TableHead>
              <TableHead className="w-28 truncate">
                {ptBR.contacts.fields.phone}
              </TableHead>
              <TableHead className="w-20 truncate">
                {ptBR.contacts.fields.city}
              </TableHead>
              <TableHead className="w-24 truncate">
                {ptBR.contacts.filters.model}
              </TableHead>
              <TableHead className="w-24 truncate">
                {ptBR.contacts.fields.stage}
              </TableHead>
              <TableHead className="w-20 truncate narrow:hidden">
                {ptBR.contacts.fields.source}
              </TableHead>
              <TableHead className="w-24 truncate">
                {ptBR.contacts.fields.assignee}
              </TableHead>
              <TableHead className="w-28 truncate">
                {ptBR.contacts.fields.tableLastInteraction}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((contact) => (
              <LinkRow
                aria-selected={selectedIds.includes(contact.id)}
                data-state={
                  selectedIds.includes(contact.id) ? 'selected' : undefined
                }
                href={`/contatos/${contact.id}`}
                key={contact.id}
              >
                <TableCell className="w-10 px-1">
                  <Checkbox
                    aria-label={ptBR.contacts.assistedSend.selectContact(
                      contact.name,
                    )}
                    checked={selectedIds.includes(contact.id)}
                    onCheckedChange={(checked) =>
                      toggleContact(contact.id, checked)
                    }
                  />
                </TableCell>
                <TableCell className="w-36 truncate">
                  <Link
                    className="flex min-w-0 items-center gap-2 font-semibold text-marinho hover:underline"
                    href={`/contatos/${contact.id}`}
                    title={contact.name}
                  >
                    <span className="truncate">{contact.name}</span>
                    {contact.isDemo ? <DemoBadge /> : null}
                  </Link>
                </TableCell>
                <TableCell className="w-28 truncate" title={contact.phone}>
                  {contact.phone}
                </TableCell>
                <TableCell className="w-20 truncate" title={contact.city}>
                  {contact.city}
                </TableCell>
                <TableCell className="w-24 truncate" title={contact.model}>
                  {contact.model}
                </TableCell>
                <TableCell className="w-24 truncate" title={contact.stage}>
                  <Tag
                    className={`max-w-full truncate ${contact.stageClass}`}
                    title={contact.stage}
                  >
                    {contact.stage}
                  </Tag>
                </TableCell>
                <TableCell
                  className="w-20 truncate narrow:hidden"
                  title={contact.sourceDetail ?? contact.source}
                >
                  {contact.source}
                </TableCell>
                <TableCell className="w-24 truncate" title={contact.assignee}>
                  {contact.assignee}
                </TableCell>
                <TableCell
                  className="w-28 truncate"
                  title={contact.lastInteraction}
                >
                  {contact.lastInteraction}
                </TableCell>
              </LinkRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          nextHref={nextHref}
          page={page}
          previousHref={previousHref}
          showingLabel={showingLabel}
          totalPages={totalPages}
        />
      </div>
    </div>
  );
}
