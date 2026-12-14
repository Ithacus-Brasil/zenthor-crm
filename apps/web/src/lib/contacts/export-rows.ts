import {
  formatDateBR,
  formatDateTimeBR,
  formatPhoneBR,
  TIMEZONE,
} from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

type ContactRow = Database['public']['Tables']['contacts']['Row'];

export type ContactExportContact = Pick<
  ContactRow,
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
  | 'lost_at'
  | 'created_at'
  | 'updated_at'
  | 'anonymized_at'
> & {
  contact_tags: readonly { tag_id: string }[];
  lost_reason_id?: string | null;
  recovery_date?: string | null;
};

export type ContactExportLookups = {
  stages: ReadonlyMap<string, string>;
  profiles: ReadonlyMap<string, string>;
  details: ReadonlyMap<string, string>;
  products: ReadonlyMap<string, string>;
  tags: ReadonlyMap<string, string>;
  lostReasons?: ReadonlyMap<string, string>;
};

export type ContactExportOptions = {
  includeLostFields?: boolean;
};

export function contactExportHeaders({
  includeLostFields = false,
}: ContactExportOptions = {}) {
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

  if (!includeLostFields) return headers;
  return [
    ...headers,
    ptBR.contacts.savedListPage.lostDate,
    ptBR.contacts.savedListExport.lostReason,
    ptBR.contacts.savedListExport.recoveryDate,
  ];
}

export function buildContactExportRows(
  contacts: readonly ContactExportContact[],
  lookups: ContactExportLookups,
  { includeLostFields = false }: ContactExportOptions = {},
) {
  return contacts.map((contact) => {
    const anonymized = Boolean(contact.anonymized_at);
    const assignee =
      contact.assignee_kind === 'ai'
        ? ptBR.contacts.filters.ai
        : contact.assignee_kind === 'none'
          ? ptBR.contacts.filters.noAssignee
          : (lookups.profiles.get(contact.assignee_user_id ?? '') ??
            ptBR.contacts.filters.noAssignee);
    const source = contact.source_type
      ? ptBR.settings.sources.groups[contact.source_type]
      : '';
    const row = [
      anonymized ? ptBR.contacts.anonymize.label : (contact.name ?? ''),
      anonymized || !contact.phone_e164
        ? ''
        : formatPhoneBR(contact.phone_e164),
      anonymized ? '' : (contact.city ?? ''),
      ptBR.contacts.activity.status[contact.status],
      contact.stage_id
        ? (lookups.stages.get(contact.stage_id) ?? ptBR.contacts.unknown)
        : ptBR.contacts.filters.outsidePipeline,
      assignee,
      source,
      contact.source_detail_id
        ? (lookups.details.get(contact.source_detail_id) ?? '')
        : '',
      contact.model_interest_id
        ? (lookups.products.get(contact.model_interest_id) ?? '')
        : '',
      contact.contact_tags
        .map(({ tag_id }) => lookups.tags.get(tag_id))
        .filter((tag): tag is string => Boolean(tag))
        .join(', '),
      contact.opt_out ? ptBR.contacts.filters.yes : ptBR.contacts.filters.no,
      anonymized ? '' : (contact.notes ?? ''),
      formatDateTimeBR(contact.created_at),
      formatDateTimeBR(contact.updated_at),
    ];

    if (includeLostFields) {
      row.push(
        contact.lost_at ? formatDateTimeBR(contact.lost_at) : '',
        contact.lost_reason_id
          ? (lookups.lostReasons?.get(contact.lost_reason_id) ?? '')
          : '',
        contact.recovery_date
          ? formatDateBR(`${contact.recovery_date}T12:00:00.000Z`)
          : '',
      );
    }

    return row;
  });
}

export function exportDate(date = new Date()) {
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

export function savedListSlug(name: string) {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'lista'
  );
}
