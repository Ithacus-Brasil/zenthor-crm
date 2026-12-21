import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { SearchX, Users } from 'lucide-react';
import {
  ContactsListTable,
  type ContactsListTableRow,
} from '@/components/contacts/contacts-list-table';
import { ContactFilterToolbar } from '@/components/contacts/contact-filter-toolbar';
import { PageHeader } from '@/components/app/page-header';
import type {
  ActiveContactFilter,
  ContactFilterDefinition,
  ContactFilterKey,
} from '@/components/contacts/contact-filter-toolbar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ExportCsvButton } from '@/components/contacts/export-csv-button';
import { EmptyState } from '@/components/ui/empty-state';
import { TablePagination } from '@/components/ui/table-pagination';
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

const pageSize = 25;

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
  if (systemKind === 'won') {
    return 'border-l-2 border-l-verde bg-verde/8 text-marinho';
  }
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
      removeLabel: ptBR.contacts.filters.stage,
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
      removeLabel: ptBR.contacts.filters.assignee,
      label: `${ptBR.contacts.filters.assignee}: ${assigneeLabel}`,
    });
  }
  if (filters.origem) {
    activeFilters.push({
      key: 'origem',
      removeLabel: ptBR.contacts.filters.source,
      label: `${ptBR.contacts.filters.source}: ${contactSourceLabel(filters.origem)}`,
    });
  }
  if (filters.detalhe) {
    activeFilters.push({
      key: 'detalhe',
      removeLabel: ptBR.contacts.filters.sourceDetail,
      label: `${ptBR.contacts.filters.sourceDetail}: ${detailsById.get(filters.detalhe)?.label ?? ptBR.contacts.unknown}`,
    });
  }
  if (filters.modelo) {
    const product = productsById.get(filters.modelo);
    activeFilters.push({
      key: 'modelo',
      removeLabel: ptBR.contacts.filters.model,
      label: `${ptBR.contacts.filters.model}: ${product ? productLabel(product) : ptBR.contacts.unknown}`,
    });
  }
  if (filters.cidade) {
    activeFilters.push({
      key: 'cidade',
      removeLabel: ptBR.contacts.filters.city,
      label: `${ptBR.contacts.filters.city}: ${filters.cidade}`,
    });
  }
  if (filters.etiqueta) {
    activeFilters.push({
      key: 'etiqueta',
      removeLabel: ptBR.contacts.filters.tag,
      label: `${ptBR.contacts.filters.tag}: ${tagsById.get(filters.etiqueta)?.name ?? ptBR.contacts.unknown}`,
    });
  }
  if (filters.optout !== undefined) {
    activeFilters.push({
      key: 'optout',
      removeLabel: ptBR.contacts.filters.optOut,
      label: `${ptBR.contacts.filters.optOut}: ${
        filters.optout ? ptBR.contacts.filters.yes : ptBR.contacts.filters.no
      }`,
    });
  }
  if (filters.status) {
    activeFilters.push({
      key: 'status',
      removeLabel: ptBR.contacts.filters.status,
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
  const selectionKey = `${filterParams(filters).toString()}|${page}`;
  const tableRows: ContactsListTableRow[] = contacts.map((contact) => {
    const stage = contact.stage_id
      ? stagesById.get(contact.stage_id)
      : undefined;
    const name = contact.anonymized_at
      ? ptBR.contacts.anonymize.label
      : (contact.name ??
        (contact.phone_e164
          ? formatPhoneBR(contact.phone_e164)
          : ptBR.contacts.unknown));
    const product = contact.model_interest_id
      ? productsById.get(contact.model_interest_id)
      : undefined;
    const assignee =
      contact.assignee_kind === 'ai'
        ? ptBR.contacts.filters.ai
        : contact.assignee_kind === 'user' && contact.assignee_user_id
          ? firstName(profilesById.get(contact.assignee_user_id)?.full_name)
          : ptBR.contacts.unknown;
    const lastInteraction = formatContactInteractionDate(
      latestInteraction(contact),
    );

    return {
      assignee,
      city: contact.city ?? ptBR.contacts.unknown,
      id: contact.id,
      isDemo: contact.is_demo,
      lastInteraction,
      model: product ? productLabel(product) : ptBR.contacts.unknown,
      name,
      phone: contact.phone_e164
        ? formatPhoneBR(contact.phone_e164)
        : ptBR.contacts.unknown,
      source: contactSourceLabel(contact.source_type),
      sourceDetail: contact.source_detail_id
        ? detailsById.get(contact.source_detail_id)?.label
        : undefined,
      stage: stage?.name ?? ptBR.contacts.filters.outsidePipeline,
      stageClass: stageTagClass(stage?.system_kind),
    };
  });

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        actions={
          <>
            {user.permissions.includes('contacts.import') ? (
              <Button asChild variant="secondary">
                <Link href="/contatos/importar">
                  {ptBR.contacts.import.button}
                </Link>
              </Button>
            ) : null}
            {user.permissions.includes('contacts.export') ? (
              <ExportCsvButton
                disabledDescription={ptBR.contacts.exportEmptyTooltip}
                href={exportHref(filters)}
                label={ptBR.contacts.exportCsv}
                rowCount={count}
              />
            ) : null}
            <Button asChild>
              <Link href="/contatos/novo">{ptBR.contacts.newContact}</Link>
            </Button>
          </>
        }
        subtitle={`${count} contatos.`}
        title={title}
      />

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

      {loadError && contacts.length === 0 ? null : contacts.length === 0 ? (
        <div className="overflow-hidden rounded-card border border-fio bg-branco">
          <EmptyState
            action={
              hasActiveFilters ? (
                <Button asChild variant="secondary">
                  <Link href="/contatos">{ptBR.contacts.clearFilters}</Link>
                </Button>
              ) : (
                <Button asChild>
                  <Link href="/contatos/novo">{ptBR.contacts.newContact}</Link>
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
          <TablePagination
            nextHref={pageHref(filters, Math.min(totalPages, page + 1))}
            page={page}
            previousHref={pageHref(filters, Math.max(1, page - 1))}
            showingLabel={showingLabel}
            totalPages={totalPages}
          />
        </div>
      ) : (
        <ContactsListTable
          canExport={user.permissions.includes('contacts.export')}
          key={selectionKey}
          nextHref={pageHref(filters, Math.min(totalPages, page + 1))}
          page={page}
          previousHref={pageHref(filters, Math.max(1, page - 1))}
          rows={tableRows}
          selectionKey={selectionKey}
          showingLabel={showingLabel}
          totalPages={totalPages}
        />
      )}
    </div>
  );
}
