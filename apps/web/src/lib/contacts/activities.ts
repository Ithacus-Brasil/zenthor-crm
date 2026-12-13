import { formatCurrencyBRL, formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

type ActivityRow = Database['public']['Tables']['activities']['Row'];
type ActivityType = Database['public']['Enums']['activity_type'];

export type ActivityLookups = {
  profiles?: Readonly<Record<string, string>>;
  stages?: Readonly<Record<string, string>>;
  products?: Readonly<Record<string, string>>;
  variants?: Readonly<Record<string, string>>;
  sourceDetails?: Readonly<Record<string, string>>;
};

export type ActivityDescription = {
  title: string;
  detail?: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asText(value: unknown) {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function lookupValue(
  lookup: Readonly<Record<string, string>> | undefined,
  id: unknown,
) {
  return typeof id === 'string'
    ? (lookup?.[id] ?? ptBR.contacts.activity.unknown)
    : ptBR.contacts.activity.unknown;
}

function sourceTypeLabel(value: unknown) {
  if (value === 'seeds' || value === 'nets' || value === 'spears') {
    return ptBR.settings.sources.groups[value];
  }

  return ptBR.contacts.activity.unknown;
}

function assignedLabel(
  kind: unknown,
  userId: unknown,
  lookups: ActivityLookups,
) {
  if (kind === 'ai') {
    return ptBR.contacts.activity.ai;
  }

  if (kind === 'user') {
    return lookupValue(lookups.profiles, userId);
  }

  return ptBR.contacts.activity.noAssignee;
}

function displayFieldValue(
  field: string,
  value: unknown,
  lookups: ActivityLookups,
) {
  if (value === null || value === undefined || value === '') {
    return ptBR.contacts.activity.unknown;
  }

  if (field === 'model_interest_id') {
    return lookupValue(lookups.products, value);
  }

  if (field === 'source_detail_id') {
    return lookupValue(lookups.sourceDetails, value);
  }

  if (field === 'source_type') {
    return sourceTypeLabel(value);
  }

  if (field === 'phone_e164' && typeof value === 'string') {
    return formatPhoneBR(value);
  }

  if (field === 'status' && (value === 'lead' || value === 'customer')) {
    return ptBR.contacts.activity.status[value];
  }

  return String(value);
}

function fieldChangesDetail(
  value: unknown,
  lookups: ActivityLookups,
): string | undefined {
  const fields = asRecord(value);
  const order = [
    'city',
    'name',
    'phone_e164',
    'model_interest_id',
    'source_type',
    'source_detail_id',
    'notes',
    'status',
  ] as const;
  const changes = order.flatMap((field) => {
    const change = asRecord(fields[field]);

    if (!Object.hasOwn(fields, field)) {
      return [];
    }

    const label = ptBR.contacts.activity.fields[field];
    const from = displayFieldValue(field, change.from, lookups);
    const to = displayFieldValue(field, change.to, lookups);
    return [`${label}: ${from} → ${to}`];
  });

  return changes.length > 0 ? changes.join('; ') : undefined;
}

function getTitle(type: ActivityType) {
  const titles: Record<ActivityType, string> = {
    created: ptBR.contacts.activity.created,
    stage_changed: ptBR.contacts.activity.stageChanged,
    assigned: ptBR.contacts.activity.assigned,
    visit_scheduled: ptBR.contacts.activity.visitScheduled,
    visit_attended: ptBR.contacts.activity.visitAttended,
    visit_no_show: ptBR.contacts.activity.visitNoShow,
    visit_cancelled: ptBR.contacts.activity.visitCancelled,
    task_created: ptBR.contacts.activity.taskCreated,
    task_done: ptBR.contacts.activity.taskDone,
    won: ptBR.contacts.activity.won,
    lost: ptBR.contacts.activity.lost,
    note: ptBR.contacts.activity.note,
    opt_out: ptBR.contacts.activity.optOut,
    ai_handoff: ptBR.contacts.activity.aiHandoff,
    field_changed: ptBR.contacts.activity.fieldChanged,
    ai_paused: ptBR.contacts.activity.aiPaused,
    ai_resumed: ptBR.contacts.activity.aiResumed,
    inbox_changed: ptBR.contacts.activity.inboxChanged,
  };

  return titles[type];
}

export function describeActivity(
  activity: Pick<ActivityRow, 'type' | 'payload'>,
  lookups: ActivityLookups = {},
): ActivityDescription {
  const payload = asRecord(activity.payload);
  const title = getTitle(activity.type);

  switch (activity.type) {
    case 'created': {
      const sourceType = asText(payload.source_type);
      const sourceDetailId = asText(payload.source_detail_id);
      const origin = [
        sourceType ? sourceTypeLabel(sourceType) : undefined,
        sourceDetailId
          ? lookupValue(lookups.sourceDetails, sourceDetailId)
          : undefined,
      ].filter(Boolean);

      return {
        title,
        ...(origin.length > 0
          ? {
              detail: `${ptBR.contacts.activity.source}: ${origin.join(' · ')}`,
            }
          : {}),
      };
    }
    case 'stage_changed': {
      const from =
        asText(payload.from_name) ??
        lookupValue(lookups.stages, payload.from_stage_id);
      const to =
        asText(payload.to_name) ??
        lookupValue(lookups.stages, payload.to_stage_id);
      return { title, detail: `${from} → ${to}` };
    }
    case 'assigned':
      return {
        title,
        detail: `${assignedLabel(payload.from_kind, payload.from_user_id, lookups)} → ${assignedLabel(payload.to_kind, payload.to_user_id, lookups)}`,
      };
    case 'field_changed': {
      const detail = fieldChangesDetail(payload.fields, lookups);
      return {
        title,
        ...(detail ? { detail } : {}),
      };
    }
    case 'won': {
      const product = lookupValue(lookups.products, payload.product_id);
      const variant = lookupValue(lookups.variants, payload.variant_id);
      const value =
        typeof payload.value === 'number' && Number.isFinite(payload.value)
          ? formatCurrencyBRL(payload.value)
          : ptBR.contacts.activity.unknown;
      return { title, detail: `${product} · ${variant} · ${value}` };
    }
    case 'note': {
      const detail = asText(payload.text);
      return { title, ...(detail ? { detail } : {}) };
    }
    case 'lost': {
      const detail = asText(payload.reason) ?? asText(payload.comment);
      return {
        title,
        ...(detail ? { detail } : {}),
      };
    }
    case 'visit_scheduled':
    case 'visit_attended':
    case 'visit_no_show':
    case 'visit_cancelled':
    case 'task_created':
    case 'task_done':
    case 'opt_out':
    case 'ai_handoff':
    case 'ai_paused':
    case 'ai_resumed':
      return { title };
    case 'inbox_changed': {
      const inboxLabel = (value: unknown) =>
        value === 'other'
          ? ptBR.conversations.inboxOther
          : value === 'sales'
            ? ptBR.conversations.inboxSales
            : ptBR.contacts.activity.unknown;
      return {
        title,
        detail: `${inboxLabel(payload.from)} → ${inboxLabel(payload.to)}`,
      };
    }
  }
}

export function actorLabel(
  activity: Pick<ActivityRow, 'actor_kind' | 'actor_id'>,
  lookups: Pick<ActivityLookups, 'profiles'> = {},
) {
  if (activity.actor_kind === 'ai') {
    return ptBR.contacts.activity.ai;
  }

  if (activity.actor_kind === 'system') {
    return ptBR.contacts.activity.system;
  }

  return lookupValue(lookups.profiles, activity.actor_id);
}
