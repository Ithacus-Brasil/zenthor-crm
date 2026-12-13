import { getCurrentUser } from '@/lib/auth/current-user';
import { toCsv } from '@/lib/contacts/csv';
import {
  buildContactExportRows,
  contactExportHeaders,
  exportDate,
  savedListSlug,
  type ContactExportContact,
} from '@/lib/contacts/export-rows';
import { savedListFiltersSchema } from '@/lib/lists/filters';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type SavedListExportContact = ContactExportContact & {
  lost_reason_id: string | null;
  recovery_date: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pageSize = 1000;

function serverError() {
  return new Response(ptBR.contacts.savedListExport.error, { status: 500 });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user.permissions.includes('contacts.export')) {
    return new Response(ptBR.contacts.errors.exportPermission, {
      status: 403,
    });
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return new Response(ptBR.contacts.savedListPage.loadError, {
      status: 404,
    });
  }

  const supabase = await createClient();
  const { data: list, error: listError } = await supabase
    .from('saved_lists')
    .select('id, name, filters')
    .eq('id', id)
    .maybeSingle();
  if (listError || !list) {
    return new Response(ptBR.contacts.savedListPage.loadError, {
      status: 404,
    });
  }

  const parsedFilters = savedListFiltersSchema.safeParse(list.filters);
  if (!parsedFilters.success) return serverError();

  const contacts: SavedListExportContact[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .rpc(
        'list_contacts',
        { p_filters: parsedFilters.data },
        { count: 'exact' },
      )
      .range(offset, offset + pageSize - 1);
    if (error) return serverError();

    const page = data ?? [];
    if (page.length > 0) {
      const { data: contactTags, error: tagError } = await supabase
        .from('contact_tags')
        .select('contact_id, tag_id')
        .in(
          'contact_id',
          page.map(({ id: contactId }) => contactId),
        );
      if (tagError) return serverError();

      const tagsByContact = new Map<string, { tag_id: string }[]>();
      for (const { contact_id, tag_id } of contactTags ?? []) {
        const tags = tagsByContact.get(contact_id) ?? [];
        tags.push({ tag_id });
        tagsByContact.set(contact_id, tags);
      }

      contacts.push(
        ...page.map((contact) => ({
          ...contact,
          contact_tags: tagsByContact.get(contact.id) ?? [],
        })),
      );
    }

    if (page.length < pageSize) break;
  }

  const [
    stagesResult,
    profilesResult,
    detailsResult,
    productsResult,
    tagsResult,
    lostReasonsResult,
  ] = await Promise.all([
    supabase.from('pipeline_stages').select('id, name'),
    supabase.from('profiles').select('id, full_name'),
    supabase.from('source_details').select('id, label'),
    supabase.from('products').select('id, brand, model, version'),
    supabase.from('tags').select('id, name'),
    supabase.from('lost_reasons').select('id, label'),
  ]);

  if (
    stagesResult.error ||
    profilesResult.error ||
    detailsResult.error ||
    productsResult.error ||
    tagsResult.error ||
    lostReasonsResult.error
  ) {
    return serverError();
  }

  const stages = new Map(
    (stagesResult.data ?? []).map(({ id: stageId, name }) => [stageId, name]),
  );
  const profiles = new Map(
    (profilesResult.data ?? []).map(({ id: profileId, full_name }) => [
      profileId,
      full_name,
    ]),
  );
  const details = new Map(
    (detailsResult.data ?? []).map(({ id: detailId, label }) => [
      detailId,
      label,
    ]),
  );
  const products = new Map(
    (productsResult.data ?? []).map(
      ({ id: productId, brand, model, version }) => [
        productId,
        [brand, model, version].filter(Boolean).join(' '),
      ],
    ),
  );
  const tags = new Map(
    (tagsResult.data ?? []).map(({ id: tagId, name }) => [tagId, name]),
  );
  const lostReasons = new Map(
    (lostReasonsResult.data ?? []).map(({ id: reasonId, label }) => [
      reasonId,
      label,
    ]),
  );
  const rows = buildContactExportRows(
    contacts,
    {
      stages,
      profiles,
      details,
      products,
      tags,
      lostReasons,
    },
    { includeLostFields: true },
  );
  const body = toCsv(contactExportHeaders({ includeLostFields: true }), rows);
  const filename = `lista-${savedListSlug(list.name)}-${exportDate()}.csv`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
