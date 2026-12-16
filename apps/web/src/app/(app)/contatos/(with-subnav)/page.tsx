import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { ChevronLeft, ChevronRight, SearchX, Users } from 'lucide-react';
import { ContactFilterToolbar } from '@/components/contacts/contact-filter-toolbar';
import type {
  ActiveContactFilter,
  ContactFilterDefinition,
  ContactFilterKey,
} from '@/components/contacts/contact-filter-toolbar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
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
import { getCurrentUser } from '@/lib/auth/current-user';
import { formatContactInteractionDate } from '@/lib/contacts/dates';
import {
  type ContactFilters,
  parseContactFilters,
} from '@/lib/contacts/filters';
import { buildContactsQuery } from '@/lib/contacts/query';
import { productLabel } from '@/lib/inventory/product-label';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type ContactsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const pageSize = 50;

function filterParams(filters: ContactFilters) {
  const params = new URLSearchParams();

  if (filters.q) params.set('q', filters.q);
  if (filters.etapa) params.set('etapa', filters.etapa);
  if (filters.responsavel) params.set('responsavel', filters.responsavel);
  if (filters.origem) params.set('origem', filters.origem);
  if (filters.detalhe) params.set('detalhe', filters.detalhe);
  if (filters.modelo) params.set('modelo', filters.modelo);
  if (filters.cidade) params.set('cidade', filters.cidade);
  if (filters.etiqueta) params.set('etiqueta', filters.etiqueta);
  if (filters.optout !== undefined) {
    params.set('optout', filters.optout ? 'sim' : 'nao');
  }
  if (filters.status) params.set('status', filters.status);

  return params;
}

function pageHref(filters: ContactFilters, page: number) {
  const params = filterParams(filters);
  if (page > 1) params.set('pagina', String(page));
  const query = params.toString();

  return query ? `/contatos?${query}` : '/contatos';
}

function exportHref(filters: ContactFilters) {
  const query = filterParams(filters).toString();
  return query ? `/contatos/exportar?${query}` : '/contatos/exportar';
}

function latestInteraction(contact: {
  last_inbound_at: string | null;
  last_outbound_at: string | null;
}) {
  return [contact.last_inbound_at, contact.last_outbound_at]
    .filter((value): value is string => value !== null)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1);
}

function firstName(value: string | undefined) {
  return value?.trim().split(/\s+/)[0] || ptBR.contacts.unknown;
}

function contactSourceLabel(sourceType: string | null) {
  if (
    sourceType === 'seeds' ||
    sourceType === 'nets' ||
    sourceType === 'spears'
  ) {
    return ptBR.settings.sources.groups[sourceType];
  }

  return ptBR.contacts.unknown;
}

function stageTagClass(systemKind: string | null | undefined) {
  if (systemKind === 'won') return 'bg-verde/8 text-verde';
  if (systemKind === 'lost') return 'bg-alerta/8 text-alerta';
  return 'bg-faixa text-marinho';
}

export default async function ContactsPage({
  searchParams,
}: ContactsPageProps) {
  const [rawParams, user] = await Promise.all([searchParams, getCurrentUser()]);
  const filters = parseContactFilters(rawParams);
  const page = filters.pagina ?? 1;
  const supabase = await createClient();
  const contactsQuery = buildContactsQuery(supabase, {
    ...filters,
    currentUserId: user.id,
  }).range((page - 1) * pageSize, page * pageSize - 1);

  const [
    contactsResult,
    stagesResult,
    profilesResult,
    detailsResult,
    productsResult,
    tagsResult,
  ] = await Promise.all([
    contactsQuery,
    supabase
      .from('pipeline_stages')
      .select('id, name, phase, position, system_kind')
      .order('phase')
      .order('position'),
    supabase
      .from('profiles')
      .select('id, full_name, active')
      .order('full_name'),
    supabase
      .from('source_details')
      .select('id, source_type, label, active')
      .order('label'),
    supabase
      .from('products')
      .select('id, brand, model, version, active')
      .order('brand')
      .order('model'),
    supabase.from('tags').select('id, name, color').order('name'),
  ]);

  const contacts = contactsResult.data ?? [];
  const stages = stagesResult.data ?? [];
  const profiles = profilesResult.data ?? [];
  const details = detailsResult.data ?? [];
  const products = productsResult.data ?? [];
  const tags = tagsResult.data ?? [];
  const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
  const tagsByContact = new Map<
    string,
    { id: string; name: string; color: string }[]
  >();

  for (const contact of contacts) {
    for (const { tag_id } of contact.contact_tags ?? []) {
      const tag = tagsById.get(tag_id);
      if (!tag) continue;
      const currentTags = tagsByContact.get(contact.id) ?? [];
      currentTags.push(tag);
      tagsByContact.set(contact.id, currentTags);
    }
  }

  const stagesById = new Map(stages.map((stage) => [stage.id, stage]));
  const profilesById = new Map(
    profiles.map((profile) => [profile.id, profile]),
  );
  const detailsById = new Map(details.map((detail) => [detail.id, detail]));
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const count = contactsResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const firstResult = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastResult = Math.min(page * pageSize, count);
  const loadError = [
    contactsResult.error,
    stagesResult.error,
    profilesResult.error,
    detailsResult.error,
    productsResult.error,
    tagsResult.error,
  ].some(Boolean);

  const filterValues: Partial<Record<ContactFilterKey, string>> = {
    etapa: filters.etapa,
    responsavel: filters.responsavel,
    origem: filters.origem,
    detalhe: filters.detalhe,
    modelo: filters.modelo,
    cidade: filters.cidade,
    etiqueta: filters.etiqueta,
    optout:
      filters.optout === undefined ? undefined : filters.optout ? 'sim' : 'nao',
    status: filters.status,
  };

  const definitions: ContactFilterDefinition[] = [
    {
      key: 'etapa',
      label: ptBR.contacts.filters.stage,
      options: [
        {
          value: 'fora',
          label: ptBR.contacts.filters.outsidePipeline,
        },
        ...stages.map((stage) => ({ value: stage.id, label: stage.name })),
      ],
    },
    {
      key: 'responsavel',
      label: ptBR.contacts.filters.assignee,
      options: [
        { value: 'eu', label: ptBR.contacts.filters.me },
        { value: 'nenhum', label: ptBR.contacts.filters.noAssignee },
        { value: 'ia', label: ptBR.contacts.filters.ai },
        ...profiles.map((profile) => ({
          value: profile.id,
          label: `${profile.full_name}${profile.active ? '' : ptBR.contacts.filters.inactiveSuffix}`,
        })),
      ],
    },
    {
      key: 'origem',
      label: ptBR.contacts.filters.source,
      options: (['seeds', 'nets', 'spears'] as const).map((sourceType) => ({
        value: sourceType,
        label: ptBR.settings.sources.groups[sourceType],
      })),
    },
    {
      key: 'detalhe',
      label: ptBR.contacts.filters.sourceDetail,
      options: details.map((detail) => ({
        value: detail.id,
        label: `${ptBR.settings.sources.groups[detail.source_type]} · ${detail.label}${detail.active ? '' : ptBR.contacts.filters.inactiveSuffix}`,
      })),
    },
    {
      key: 'modelo',
      label: ptBR.contacts.filters.model,
      options: products.map((product) => ({
        value: product.id,
        label: `${productLabel(product)}${product.active ? '' : ptBR.contacts.filters.inactiveSuffix}`,
      })),
    },
    {
      key: 'cidade',
      label: ptBR.contacts.filters.city,
    },
    {
      key: 'etiqueta',
      label: ptBR.contacts.filters.tag,
      options: tags.map((tag) => ({ value: tag.id, label: tag.name })),
    },
    {
      key: 'optout',
      label: ptBR.contacts.filters.optOut,
      options: [
        { value: 'sim', label: ptBR.contacts.filters.yes },
        { value: 'nao', label: ptBR.contacts.filters.no },
      ],
    },
    {
      key: 'status',
      label: ptBR.contacts.filters.status,
      options: [
        { value: 'lead', label: ptBR.contacts.filters.lead },
        { value: 'cliente', label: ptBR.contacts.filters.customer },
      ],
    },
  ];

  const activeFilters: ActiveContactFilter[] = [];

  if (filters.etapa) {
    activeFilters.push({
      key: 'etapa',
      label: `${ptBR.contacts.filters.stage}: ${
        filters.etapa === 'fora'
          ? ptBR.contacts.filters.outsidePipeline
          : (stagesById.get(filters.etapa)?.name ?? ptBR.contacts.unknown)
      }`,
    });
  }
  if (filters.responsavel) {
    const assigneeLabel =
      filters.responsavel === 'eu'
        ? ptBR.contacts.filters.me
        : filters.responsavel === 'nenhum'
          ? ptBR.contacts.filters.noAssignee
          : filters.responsavel === 'ia'
            ? ptBR.contacts.filters.ai
            : firstName(profilesById.get(filters.responsavel)?.full_name);
    activeFilters.push({
      key: 'responsavel',
      label: `${ptBR.contacts.filters.assignee}: ${assigneeLabel}`,
    });
  }
  if (filters.origem) {
    activeFilters.push({
      key: 'origem',
      label: `${ptBR.contacts.filters.source}: ${contactSourceLabel(filters.origem)}`,
    });
  }
  if (filters.detalhe) {
    activeFilters.push({
      key: 'detalhe',
      label: `${ptBR.contacts.filters.sourceDetail}: ${detailsById.get(filters.detalhe)?.label ?? ptBR.contacts.unknown}`,
    });
  }
  if (filters.modelo) {
    const product = productsById.get(filters.modelo);
    activeFilters.push({
      key: 'modelo',
      label: `${ptBR.contacts.filters.model}: ${product ? productLabel(product) : ptBR.contacts.unknown}`,
    });
  }
  if (filters.cidade) {
    activeFilters.push({
      key: 'cidade',
      label: `${ptBR.contacts.filters.city}: ${filters.cidade}`,
    });
  }
  if (filters.etiqueta) {
    activeFilters.push({
      key: 'etiqueta',
      label: `${ptBR.contacts.filters.tag}: ${tagsById.get(filters.etiqueta)?.name ?? ptBR.contacts.unknown}`,
    });
  }
  if (filters.optout !== undefined) {
    activeFilters.push({
      key: 'optout',
      label: `${ptBR.contacts.filters.optOut}: ${
        filters.optout ? ptBR.contacts.filters.yes : ptBR.contacts.filters.no
      }`,
    });
  }
  if (filters.status) {
    activeFilters.push({
      key: 'status',
      label: `${ptBR.contacts.filters.status}: ${
        filters.status === 'lead'
          ? ptBR.contacts.filters.lead
          : ptBR.contacts.filters.customer
      }`,
    });
  }

  const showingLabel = ptBR.contacts.pagination.showing
    .replace('{start}', String(firstResult))
    .replace('{end}', String(lastResult))
    .replace('{total}', String(count));
  const title =
    filters.responsavel === 'eu'
      ? ptBR.contacts.myContacts
      : ptBR.contacts.allContacts;
  const hasActiveFilters =
    Boolean(filters.q) || activeFilters.length > 0 || page > 1;

  return (
    <div className="w-full min-w-0 space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-page-title">{title}</h1>
          <p className="text-[13px] text-texto2">{count} contatos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.permissions.includes('contacts.export') ? (
            <Button asChild variant="secondary">
              <Link href={exportHref(filters)}>{ptBR.contacts.exportCsv}</Link>
            </Button>
          ) : null}
          <Button asChild>
            <Link href="/contatos/novo">{ptBR.contacts.newContact}</Link>
          </Button>
        </div>
      </header>

      {loadError ? (
        <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
          {ptBR.contacts.errors.load}
        </Card>
      ) : null}

      <ContactFilterToolbar
        activeFilters={activeFilters}
        definitions={definitions}
        filterValues={filterValues}
        query={filters.q}
      />

      {loadError && contacts.length === 0 ? null : (
        <div className="overflow-hidden rounded-card border border-fio bg-branco">
          {contacts.length === 0 ? (
            <EmptyState
              action={
                hasActiveFilters ? (
                  <Button asChild variant="secondary">
                    <Link href="/contatos">{ptBR.contacts.clearFilters}</Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/contatos/novo">
                      {ptBR.contacts.newContact}
                    </Link>
                  </Button>
                )
              }
              description={
                hasActiveFilters
                  ? ptBR.contacts.emptyStates.noResultsDescription
                  : ptBR.contacts.emptyStates.noContactsDescription
              }
              icon={hasActiveFilters ? SearchX : Users}
              title={
                hasActiveFilters
                  ? ptBR.contacts.emptyStates.noResultsTitle
                  : ptBR.contacts.emptyStates.noContactsTitle
              }
            />
          ) : (
            <Table
              className="min-w-[930px]"
              containerClassName="rounded-none border-0 bg-branco"
            >
              <TableHeader>
                <TableRow className="h-9 hover:bg-fundo">
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.name}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.phone}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.city}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.filters.model}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.stage}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.source}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.assignee}
                  </TableHead>
                  <TableHead className="whitespace-nowrap">
                    {ptBR.contacts.fields.tableLastInteraction}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => {
                  const stage = contact.stage_id
                    ? stagesById.get(contact.stage_id)
                    : undefined;
                  const name = contact.anonymized_at
                    ? ptBR.contacts.anonymize.label
                    : (contact.name ??
                      (contact.phone_e164
                        ? formatPhoneBR(contact.phone_e164)
                        : ptBR.contacts.unknown));
                  const sourceDetail = contact.source_detail_id
                    ? detailsById.get(contact.source_detail_id)?.label
                    : undefined;
                  const product = contact.model_interest_id
                    ? productsById.get(contact.model_interest_id)
                    : undefined;
                  const assignee =
                    contact.assignee_kind === 'ai'
                      ? ptBR.contacts.filters.ai
                      : contact.assignee_kind === 'user' &&
                          contact.assignee_user_id
                        ? firstName(
                            profilesById.get(contact.assignee_user_id)
                              ?.full_name,
                          )
                        : ptBR.contacts.unknown;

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
                      <TableCell className="max-w-[140px] whitespace-nowrap">
                        <span
                          className="block max-w-[140px] truncate"
                          title={
                            product
                              ? productLabel(product)
                              : ptBR.contacts.unknown
                          }
                        >
                          {product
                            ? productLabel(product)
                            : ptBR.contacts.unknown}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Tag className={stageTagClass(stage?.system_kind)}>
                          {stage?.name ?? ptBR.contacts.filters.outsidePipeline}
                        </Tag>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap"
                        title={sourceDetail}
                      >
                        {contactSourceLabel(contact.source_type)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {assignee}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[12px] text-texto2">
                        {formatContactInteractionDate(
                          latestInteraction(contact),
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          <footer className="flex flex-col gap-3 border-t border-fio px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[12px] text-texto2">{showingLabel}</span>
            <nav
              aria-label={ptBR.contacts.pagination.page}
              className="flex items-center justify-end gap-3"
            >
              <div className="flex items-center gap-2">
                {page > 1 ? (
                  <Tooltip content={ptBR.contacts.pagination.previousPage}>
                    <Button
                      aria-label={ptBR.contacts.pagination.previousPage}
                      asChild
                      className="size-10 p-0"
                      variant="secondary"
                    >
                      <Link href={pageHref(filters, page - 1)}>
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
                <span className="whitespace-nowrap text-[12px] text-texto2">
                  {ptBR.contacts.pagination.page} {page}{' '}
                  {ptBR.contacts.pagination.of} {totalPages}
                </span>
                {page < totalPages ? (
                  <Tooltip content={ptBR.contacts.pagination.nextPage}>
                    <Button
                      aria-label={ptBR.contacts.pagination.nextPage}
                      asChild
                      className="size-10 p-0"
                      variant="secondary"
                    >
                      <Link href={pageHref(filters, page + 1)}>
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
            </nav>
          </footer>
        </div>
      )}
    </div>
  );
}
