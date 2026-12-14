import { notFound } from 'next/navigation';
import { SavedListDetailClient } from '@/components/contacts/saved-list-detail-client';
import type { AssistedSendTemplateOption } from '@/components/contacts/assisted-send-dialog';
import { Card } from '@/components/ui/card';
import { getCurrentUser } from '@/lib/auth/current-user';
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
    quickRepliesResult,
    storeSettingsResult,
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
    supabase
      .from('quick_replies')
      .select('id, title')
      .eq('kind', 'quick_reply')
      .eq('active', true)
      .order('position')
      .order('title'),
    supabase
      .from('store_settings')
      .select('store_name')
      .eq('id', 1)
      .maybeSingle(),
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
  const templates: AssistedSendTemplateOption[] = [
    {
      key: 'automation:M10',
      label: ptBR.contacts.assistedSend.recoveryTemplate,
      template: { kind: 'automation', code: 'M10' },
    },
    ...(quickRepliesResult.data ?? []).map(({ id, title }) => ({
      key: `quick_reply:${id}`,
      label: title,
      template: { kind: 'quick_reply' as const, id },
    })),
  ];
  const hasLoadError = [
    contactsResult.error,
    lostReasonsResult.error,
    stagesResult.error,
    profilesResult.error,
    detailsResult.error,
    productsResult.error,
    tagsResult.error,
    quickRepliesResult.error,
  ].some(Boolean);

  return (
    <SavedListDetailClient
      key={page}
      canEdit={canEdit}
      canExport={user.permissions.includes('contacts.export')}
      canShare={user.permissions.includes('contacts.view_all')}
      contacts={contacts}
      count={count}
      filterOptions={filterOptions}
      filters={parsedFilters.data}
      hasLoadError={hasLoadError}
      labels={labels}
      listId={id}
      listName={list.name}
      ownerId={user.id}
      page={page}
      profiles={profilesResult.data ?? []}
      products={productsResult.data ?? []}
      shared={list.shared}
      shown={shown}
      storeName={storeSettingsResult.data?.store_name ?? null}
      templates={templates}
      totalPages={totalPages}
    />
  );
}
