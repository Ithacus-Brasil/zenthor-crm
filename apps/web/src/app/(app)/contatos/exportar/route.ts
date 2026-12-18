import { getCurrentUser } from '@/lib/auth/current-user';
import { parseContactFilters } from '@/lib/contacts/filters';
import { toCsv } from '@/lib/contacts/csv';
import {
  buildContactExportRows,
  contactExportHeaders,
  exportDate,
  type ContactExportContact,
} from '@/lib/contacts/export-rows';
import { buildContactsQuery } from '@/lib/contacts/query';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

function serverError() {
  return new Response(ptBR.contacts.errors.export, {
    status: 500,
  });
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const user = await getCurrentUser();

  if (!user.permissions.includes('contacts.export')) {
    return new Response(ptBR.contacts.errors.exportPermission, {
      status: 403,
    });
  }

  const searchParams = new URL(request.url).searchParams;
  const idsParam = searchParams.get('ids');
  const ids = idsParam === null ? null : idsParam.split(',');
  if (ids && (ids.length > 500 || ids.some((id) => !uuidPattern.test(id)))) {
    return new Response(null, { status: 400 });
  }

  const supabase = await createClient();
  const queryFilters =
    ids === null
      ? { ...parseContactFilters(searchParams), currentUserId: user.id }
      : { currentUserId: user.id };
  const contacts: ContactExportContact[] = [];
  const pageSize = 1000;

  for (let offset = 0; ; offset += pageSize) {
    let query = buildContactsQuery(supabase, queryFilters);
    if (ids !== null) query = query.in('id', ids);
    const { data, error } = await query.range(offset, offset + pageSize - 1);

    if (error) {
      return serverError();
    }

    const page = data ?? [];
    contacts.push(...page);

    if (page.length < pageSize) {
      break;
    }
  }

  const [
    stagesResult,
    profilesResult,
    detailsResult,
    productsResult,
    tagsResult,
  ] = await Promise.all([
    supabase.from('pipeline_stages').select('id, name'),
    supabase.from('profiles').select('id, full_name'),
    supabase.from('source_details').select('id, label'),
    supabase.from('products').select('id, brand, model, version'),
    supabase.from('tags').select('id, name'),
  ]);

  if (
    stagesResult.error ||
    profilesResult.error ||
    detailsResult.error ||
    productsResult.error ||
    tagsResult.error
  ) {
    return serverError();
  }

  const stagesById = new Map(
    (stagesResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const profilesById = new Map(
    (profilesResult.data ?? []).map(({ id, full_name }) => [id, full_name]),
  );
  const detailsById = new Map(
    (detailsResult.data ?? []).map(({ id, label }) => [id, label]),
  );
  const productsById = new Map(
    (productsResult.data ?? []).map(({ id, brand, model, version }) => [
      id,
      [brand, model, version].filter(Boolean).join(' '),
    ]),
  );
  const tagsById = new Map(
    (tagsResult.data ?? []).map(({ id, name }) => [id, name]),
  );
  const rows = buildContactExportRows(contacts, {
    stages: stagesById,
    profiles: profilesById,
    details: detailsById,
    products: productsById,
    tags: tagsById,
  });
  const body = toCsv(contactExportHeaders(), rows);
  const filename = `contatos-${exportDate()}.csv`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
