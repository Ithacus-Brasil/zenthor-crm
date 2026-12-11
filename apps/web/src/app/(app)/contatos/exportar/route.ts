import { formatDateTimeBR, formatPhoneBR, TIMEZONE } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { getCurrentUser } from '@/lib/auth/current-user';
import { parseContactFilters } from '@/lib/contacts/filters';
import { toCsv } from '@/lib/contacts/csv';
import { buildContactsQuery } from '@/lib/contacts/query';
import { createClient } from '@/lib/supabase/server';
import { ptBR } from '@/lib/i18n/pt-BR';

type ExportContact = Pick<
  Database['public']['Tables']['contacts']['Row'],
  | 'id'
  | 'name'
  | 'phone_e164'
  | 'city'
  | 'status'
  | 'stage_id'
  | 'assignee_kind'
  | 'assignee_user_id'
  | 'source_type'
  | 'source_detail_id'
  | 'model_interest_id'
  | 'opt_out'
  | 'notes'
  | 'created_at'
  | 'updated_at'
>;

const headers = [
  ptBR.contacts.fields.name,
  ptBR.contacts.fields.phone,
  ptBR.contacts.fields.city,
  ptBR.contacts.filters.status,
  ptBR.contacts.fields.stage,
  ptBR.contacts.fields.assignee,
  ptBR.contacts.fields.source,
  ptBR.contacts.fields.sourceDetail,
  ptBR.contacts.fields.model,
  ptBR.contacts.fields.tags,
  ptBR.contacts.optOutBadge,
  ptBR.contacts.fields.notes,
  ptBR.contacts.fields.createdAt,
  ptBR.contacts.fields.updatedAt,
];

function filenameDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

function serverError() {
  return new Response('Não foi possível exportar os contatos.', {
    status: 500,
  });
}

export async function GET(request: Request) {
  const user = await getCurrentUser();

  if (!user.permissions.includes('contacts.export')) {
    return new Response(ptBR.contacts.errors.exportPermission, {
      status: 403,
    });
  }

  const supabase = await createClient();
  const filters = parseContactFilters(new URL(request.url).searchParams);
  const queryFilters = { ...filters, currentUserId: user.id };
  const contacts: ExportContact[] = [];
  const tagIdsByContact = new Map<string, string[]>();
  const pageSize = 1000;

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await buildContactsQuery(
      supabase,
      queryFilters,
    ).range(offset, offset + pageSize - 1);

    if (error) {
      return serverError();
    }

    const page = data ?? [];
    contacts.push(...page);

    if (page.length > 0) {
      for (let tagOffset = 0; ; tagOffset += pageSize) {
        const { data: contactTags, error: tagError } = await supabase
          .from('contact_tags')
          .select('contact_id, tag_id')
          .in(
            'contact_id',
            page.map((contact) => contact.id),
          )
          .range(tagOffset, tagOffset + pageSize - 1);

        if (tagError) {
          return serverError();
        }

        for (const { contact_id, tag_id } of contactTags ?? []) {
          const currentTags = tagIdsByContact.get(contact_id) ?? [];
          currentTags.push(tag_id);
          tagIdsByContact.set(contact_id, currentTags);
        }

        if ((contactTags ?? []).length < pageSize) {
          break;
        }
      }
    }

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
  const rows = contacts.map((contact) => {
    const assignee =
      contact.assignee_kind === 'ai'
        ? ptBR.contacts.filters.ai
        : contact.assignee_kind === 'none'
          ? ptBR.contacts.filters.noAssignee
          : (profilesById.get(contact.assignee_user_id ?? '') ??
            ptBR.contacts.filters.noAssignee);
    const source = contact.source_type
      ? ptBR.settings.sources.groups[contact.source_type]
      : '';
    const tags = (tagIdsByContact.get(contact.id) ?? [])
      .map((tagId) => tagsById.get(tagId))
      .filter((tag): tag is string => Boolean(tag));

    return [
      contact.name ?? '',
      contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : '',
      contact.city ?? '',
      ptBR.contacts.activity.status[contact.status],
      contact.stage_id
        ? (stagesById.get(contact.stage_id) ?? ptBR.contacts.unknown)
        : ptBR.contacts.filters.outsidePipeline,
      assignee,
      source,
      contact.source_detail_id
        ? (detailsById.get(contact.source_detail_id) ?? '')
        : '',
      contact.model_interest_id
        ? (productsById.get(contact.model_interest_id) ?? '')
        : '',
      tags.join(', '),
      contact.opt_out ? ptBR.contacts.filters.yes : ptBR.contacts.filters.no,
      contact.notes ?? '',
      formatDateTimeBR(contact.created_at),
      formatDateTimeBR(contact.updated_at),
    ];
  });
  const body = toCsv(headers, rows);
  const filename = `contatos-${filenameDate(new Date())}.csv`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
