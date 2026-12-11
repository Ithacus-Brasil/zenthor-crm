import Link from 'next/link';
import { formatDateBR, formatPhoneBR } from '@zenthor/core';
import { Badge } from '@/components/ui/badge';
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
import { getCurrentUser } from '@/lib/auth/current-user';
import {
  type ContactFilters,
  parseContactFilters,
} from '@/lib/contacts/filters';
import { buildContactsQuery } from '@/lib/contacts/query';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type ContactsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const selectClassName =
  'h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-200';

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

  return `/contatos?${params.toString()}`;
}

function exportHref(filters: ContactFilters) {
  const query = filterParams(filters).toString();

  return query ? `/contatos/exportar?${query}` : '/contatos/exportar';
}

export default async function ContactsPage({
  searchParams,
}: ContactsPageProps) {
  const [{ ...rawParams }, user] = await Promise.all([
    searchParams,
    getCurrentUser(),
  ]);
  const filters = parseContactFilters(rawParams);
  const page = filters.pagina ?? 1;
  const supabase = await createClient();
  const contactsQuery = buildContactsQuery(supabase, {
    ...filters,
    currentUserId: user.id,
  }).range((page - 1) * 50, page * 50 - 1);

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
      .select('id, name, phase, position')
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

  const contacts = contactsResult?.data ?? [];
  const contactIds = contacts.map((contact) => contact.id);
  const contactTagsResult =
    contactIds.length > 0
      ? await supabase
          .from('contact_tags')
          .select('contact_id, tag_id')
          .in('contact_id', contactIds)
      : { data: [], error: null };
  const tagsById = new Map((tagsResult.data ?? []).map((tag) => [tag.id, tag]));
  const tagsByContact = new Map<
    string,
    { id: string; name: string; color: string }[]
  >();

  for (const row of contactTagsResult.data ?? []) {
    const tag = tagsById.get(row.tag_id);
    if (!tag) continue;
    const currentTags = tagsByContact.get(row.contact_id) ?? [];
    currentTags.push(tag);
    tagsByContact.set(row.contact_id, currentTags);
  }

  const stages = stagesResult.data ?? [];
  const profiles = profilesResult.data ?? [];
  const details = detailsResult.data ?? [];
  const products = productsResult.data ?? [];
  const stagesById = new Map(stages.map((stage) => [stage.id, stage]));
  const profilesById = new Map(
    profiles.map((profile) => [profile.id, profile]),
  );
  const detailsById = new Map(details.map((detail) => [detail.id, detail]));
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const count = contactsResult?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / 50));
  const loadError = [
    contactsResult.error,
    stagesResult.error,
    profilesResult.error,
    detailsResult.error,
    productsResult.error,
    tagsResult.error,
    contactTagsResult.error,
  ].some(Boolean);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-neutral-950">
            {ptBR.contacts.title}
          </h1>
          <p className="text-neutral-600">{ptBR.contacts.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.permissions.includes('contacts.export') ? (
            <Button asChild variant="outline">
              <Link href={exportHref(filters)}>{ptBR.contacts.exportCsv}</Link>
            </Button>
          ) : null}
          <Button asChild>
            <Link href="/contatos/novo">{ptBR.contacts.newContact}</Link>
          </Button>
        </div>
      </header>

      {loadError ? (
        <Card className="border-red-200 p-4 text-sm text-red-700">
          {ptBR.contacts.errors.load}
        </Card>
      ) : null}

      <Card className="p-4">
        <form action="/contatos" className="space-y-4" method="get">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.search}
              </span>
              <input
                className={selectClassName}
                defaultValue={filters.q ?? ''}
                name="q"
                type="search"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">{ptBR.contacts.filters.stage}</span>
              <select
                className={selectClassName}
                defaultValue={filters.etapa ?? ''}
                name="etapa"
              >
                <option value="">{ptBR.contacts.filters.allStages}</option>
                <option value="fora">
                  {ptBR.contacts.filters.outsidePipeline}
                </option>
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.assignee}
              </span>
              <select
                className={selectClassName}
                defaultValue={filters.responsavel ?? ''}
                name="responsavel"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                <option value="eu">{ptBR.contacts.filters.me}</option>
                <option value="nenhum">
                  {ptBR.contacts.filters.noAssignee}
                </option>
                <option value="ia">{ptBR.contacts.filters.ai}</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.full_name}
                    {!profile.active
                      ? ptBR.contacts.filters.inactiveSuffix
                      : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.source}
              </span>
              <select
                className={selectClassName}
                defaultValue={filters.origem ?? ''}
                name="origem"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                {(['seeds', 'nets', 'spears'] as const).map((sourceType) => (
                  <option key={sourceType} value={sourceType}>
                    {ptBR.settings.sources.groups[sourceType]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.sourceDetail}
              </span>
              <select
                className={selectClassName}
                defaultValue={filters.detalhe ?? ''}
                name="detalhe"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                {details.map((detail) => (
                  <option key={detail.id} value={detail.id}>
                    {ptBR.settings.sources.groups[detail.source_type]} ·{' '}
                    {detail.label}
                    {!detail.active ? ptBR.contacts.filters.inactiveSuffix : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">{ptBR.contacts.filters.model}</span>
              <select
                className={selectClassName}
                defaultValue={filters.modelo ?? ''}
                name="modelo"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {[product.brand, product.model, product.version]
                      .filter(Boolean)
                      .join(' ')}
                    {!product.active
                      ? ptBR.contacts.filters.inactiveSuffix
                      : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">{ptBR.contacts.filters.tag}</span>
              <select
                className={selectClassName}
                defaultValue={filters.etiqueta ?? ''}
                name="etiqueta"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                {(tagsResult.data ?? []).map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">{ptBR.contacts.filters.city}</span>
              <input
                className={selectClassName}
                defaultValue={filters.cidade ?? ''}
                name="cidade"
                type="search"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.optOut}
              </span>
              <select
                className={selectClassName}
                defaultValue={
                  filters.optout === undefined
                    ? ''
                    : filters.optout
                      ? 'sim'
                      : 'nao'
                }
                name="optout"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                <option value="sim">{ptBR.contacts.filters.yes}</option>
                <option value="nao">{ptBR.contacts.filters.no}</option>
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">
                {ptBR.contacts.filters.status}
              </span>
              <select
                className={selectClassName}
                defaultValue={filters.status ?? ''}
                name="status"
              >
                <option value="">{ptBR.contacts.filters.all}</option>
                <option value="lead">{ptBR.contacts.filters.lead}</option>
                <option value="cliente">
                  {ptBR.contacts.filters.customer}
                </option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{ptBR.contacts.filters.filter}</Button>
            <Button asChild variant="outline">
              <Link href="/contatos">{ptBR.contacts.filters.clear}</Link>
            </Button>
          </div>
        </form>
      </Card>

      {contacts.length === 0 ? (
        <Card className="p-8 text-center text-sm text-neutral-600">
          {ptBR.contacts.noContacts}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{ptBR.contacts.fields.name}</TableHead>
                <TableHead>{ptBR.contacts.fields.phone}</TableHead>
                <TableHead>{ptBR.contacts.fields.city}</TableHead>
                <TableHead>{ptBR.contacts.fields.stage}</TableHead>
                <TableHead>{ptBR.contacts.fields.assignee}</TableHead>
                <TableHead>{ptBR.contacts.fields.source}</TableHead>
                <TableHead>{ptBR.contacts.fields.model}</TableHead>
                <TableHead>{ptBR.contacts.fields.tags}</TableHead>
                <TableHead>{ptBR.contacts.fields.updated}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.map((contact) => {
                const name =
                  contact.name ??
                  (contact.phone_e164
                    ? formatPhoneBR(contact.phone_e164)
                    : ptBR.contacts.unknown);
                const sourceType = contact.source_type
                  ? ptBR.settings.sources.groups[contact.source_type]
                  : ptBR.contacts.unknown;
                const sourceDetail = contact.source_detail_id
                  ? (detailsById.get(contact.source_detail_id)?.label ??
                    ptBR.contacts.unknown)
                  : ptBR.contacts.unknown;
                const product = contact.model_interest_id
                  ? productsById.get(contact.model_interest_id)
                  : null;
                const model =
                  [product?.brand, product?.model, product?.version]
                    .filter(Boolean)
                    .join(' ') || ptBR.contacts.unknown;
                const stageName = contact.stage_id
                  ? (stagesById.get(contact.stage_id)?.name ??
                    ptBR.contacts.unknown)
                  : ptBR.contacts.unknown;
                const assignee =
                  contact.assignee_kind === 'ai'
                    ? ptBR.contacts.activity.ai
                    : contact.assignee_user_id
                      ? (profilesById.get(contact.assignee_user_id)
                          ?.full_name ?? ptBR.contacts.unknown)
                      : ptBR.contacts.unknown;

                return (
                  <TableRow key={contact.id}>
                    <TableCell className="min-w-36">
                      <div className="flex flex-col items-start gap-1">
                        <Link
                          className="font-medium text-neutral-950 underline-offset-4 hover:underline"
                          href={`/contatos/${contact.id}`}
                        >
                          {name}
                        </Link>
                        {contact.opt_out ? (
                          <Badge variant="outline">
                            {ptBR.contacts.optOutBadge}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {contact.phone_e164
                        ? formatPhoneBR(contact.phone_e164)
                        : ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell>
                      {contact.city ?? ptBR.contacts.unknown}
                    </TableCell>
                    <TableCell>{stageName}</TableCell>
                    <TableCell>{assignee}</TableCell>
                    <TableCell className="min-w-36">
                      <div className="flex flex-col">
                        <span>{sourceType}</span>
                        <span className="text-xs text-neutral-500">
                          {sourceDetail}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{model}</TableCell>
                    <TableCell className="min-w-36">
                      <div className="flex flex-wrap gap-1">
                        {(tagsByContact.get(contact.id) ?? []).map((tag) => (
                          <Badge
                            key={tag.id}
                            style={{ borderColor: tag.color, color: tag.color }}
                            variant="outline"
                          >
                            {tag.name}
                          </Badge>
                        ))}
                        {(tagsByContact.get(contact.id) ?? []).length === 0
                          ? ptBR.contacts.unknown
                          : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDateBR(contact.updated_at)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <nav
        aria-label={ptBR.contacts.pagination.page}
        className="flex items-center justify-between gap-3"
      >
        <span className="text-sm text-neutral-600">
          {ptBR.contacts.pagination.page} {page} {ptBR.contacts.pagination.of}{' '}
          {totalPages} · {count} {ptBR.contacts.pagination.contacts}
        </span>
        <div className="flex gap-2">
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={pageHref(filters, page - 1)}>
                {ptBR.contacts.fields.previous}
              </Link>
            </Button>
          ) : (
            <Button disabled variant="outline">
              {ptBR.contacts.fields.previous}
            </Button>
          )}
          {page < totalPages ? (
            <Button asChild variant="outline">
              <Link href={pageHref(filters, page + 1)}>
                {ptBR.contacts.fields.next}
              </Link>
            </Button>
          ) : (
            <Button disabled variant="outline">
              {ptBR.contacts.fields.next}
            </Button>
          )}
        </div>
      </nav>
    </div>
  );
}
