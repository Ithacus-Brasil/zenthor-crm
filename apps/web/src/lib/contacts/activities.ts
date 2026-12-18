import {
  formatCurrencyBRL,
  formatDateBR,
  formatPhoneBR,
  TIMEZONE,
} from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { ptBR } from '@/lib/i18n/pt-BR';

type ActivityRow = Database['public']['Tables']['activities']['Row'];
type ActivityType = Database['public']['Enums']['activity_type'];

export type ActivityLookups = {
  profiles?: Readonly<Record<string, string>>;
  stages?: Readonly<Record<string, string>>;
  products?: Readonly<Record<string, string>>;
  variants?: Readonly<Record<string, string>>;
  visits?: Readonly<Record<string, { startsAt: string }>>;
  sourceDetails?: Readonly<Record<string, string>>;
  lostReasons?: Readonly<
    Record<string, { label: string; systemKind: string | null }>
  >;
  sales?: Readonly<Record<string, ActivitySaleDetails>>;
  lostFallback?: LostActivityFallback;
};

export type ActivitySaleDetails = {
  productLabel?: string | null;
  variantColor?: string | null;
  value?: number | null;
  paymentMethod?: string | null;
  installments?: number | null;
  deliveryDate?: string | null;
};

export type LostActivityFallback = {
  reasonLabel?: string | null;
  reasonKind?: string | null;
  comment?: string | null;
  expectedPrice?: number | null;
  where?: string | null;
  productLabel?: string | null;
  variantColor?: string | null;
  backInStockAlert?: boolean | null;
  recoveryDate?: string | null;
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

function asNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function payloadValue(
  payload: Record<string, unknown>,
  field: string,
  fallback: unknown,
) {
  return Object.hasOwn(payload, field) ? payload[field] : fallback;
}

function formatDateOnly(value: unknown) {
  if (typeof value !== 'string') return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : formatDateBR(date);
}

function formatVisitDateTime(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).formatToParts(date);
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const hour = parts.find((part) => part.type === 'hour')?.value;
  const minute = parts.find((part) => part.type === 'minute')?.value;
  return day && month && hour && minute
    ? `${day}/${month} às ${hour}:${minute}`
    : undefined;
}

function visitDateDetail(
  payload: Record<string, unknown>,
  lookups: ActivityLookups,
) {
  const visitId = asText(payload.visit_id);
  return formatVisitDateTime(
    asText(payload.starts_at) ??
      (visitId ? lookups.visits?.[visitId]?.startsAt : undefined),
  );
}

function paymentMethodLabel(value: unknown) {
  if (value === 'credit_card') return 'Cartão de crédito';
  if (value === 'down_payment_card') return 'Entrada + cartão';
  if (value === 'pix') return 'Pix';
  if (value === 'cash') return 'Dinheiro';
  return undefined;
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
    visit_confirmed: ptBR.contacts.activity.visitConfirmed,
    visit_attended: ptBR.contacts.activity.visitAttended,
    visit_no_show: ptBR.contacts.activity.visitNoShow,
    visit_cancelled: ptBR.contacts.activity.visitCancelled,
    task_created: ptBR.contacts.activity.taskCreated,
    task_done: ptBR.contacts.activity.taskDone,
    cadence_started: ptBR.contacts.activity.cadenceStarted,
    cadence_stopped: ptBR.contacts.activity.cadenceStopped,
    auto_lost: ptBR.contacts.activity.autoLost,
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
      return { title: `${title}: ${from} → ${to}` };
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
    case 'visit_scheduled': {
      const modelId = asText(payload.product_id);
      const model = modelId
        ? lookupValue(lookups.products, modelId)
        : 'Sem modelo';
      const seller = lookupValue(lookups.profiles, payload.seller_id);
      const date = visitDateDetail(payload, lookups);
      const details = [
        date,
        model,
        seller === ptBR.contacts.activity.unknown ? undefined : `com ${seller}`,
      ].filter(Boolean);
      return {
        title: asText(payload.rescheduled_from)
          ? ptBR.contacts.activity.visitRescheduled
          : title,
        ...(details.length > 0 ? { detail: details.join(' · ') } : {}),
      };
    }
    case 'visit_confirmed': {
      const detail = visitDateDetail(payload, lookups);
      return { title, ...(detail ? { detail } : {}) };
    }
    case 'visit_attended': {
      const detail = visitDateDetail(payload, lookups);
      return { title, ...(detail ? { detail } : {}) };
    }
    case 'visit_no_show':
      return {
        title,
        detail: 'Não veio · tarefa de reagendamento criada',
      };
    case 'visit_cancelled': {
      const reason = asText(payload.reason);
      return {
        title,
        ...(reason ? { detail: `Motivo: ${reason}` } : {}),
      };
    }
    case 'won': {
      const sale =
        typeof payload.sale_id === 'string'
          ? lookups.sales?.[payload.sale_id]
          : undefined;
      const product =
        asText(payload.product_label) ??
        sale?.productLabel ??
        lookupValue(lookups.products, payload.product_id);
      const variant =
        asText(payload.variant_color) ??
        sale?.variantColor ??
        lookupValue(lookups.variants, payload.variant_id);
      const value = Object.hasOwn(payload, 'value')
        ? asNumber(payload.value)
        : (sale?.value ?? undefined);
      const paymentMethod = Object.hasOwn(payload, 'payment_method')
        ? paymentMethodLabel(payload.payment_method)
        : paymentMethodLabel(sale?.paymentMethod);
      const installments = Object.hasOwn(payload, 'installments')
        ? asNumber(payload.installments)
        : (sale?.installments ?? undefined);
      const deliveryDate = formatDateOnly(
        payloadValue(payload, 'delivery_date', sale?.deliveryDate),
      );
      const details = [
        product,
        variant,
        value === undefined
          ? ptBR.contacts.activity.unknown
          : formatCurrencyBRL(value),
      ];
      if (paymentMethod) details.push(paymentMethod);
      if (installments && installments > 1) {
        details.push(`${installments}x`);
      }
      if (deliveryDate) details.push(`entrega ${deliveryDate}`);
      return { title, detail: details.join(' · ') };
    }
    case 'note': {
      const detail = asText(payload.text);
      return { title, ...(detail ? { detail } : {}) };
    }
    case 'lost': {
      const reasonId = asText(payload.reason_id);
      const fallback = lookups.lostFallback;
      const reasonLabel =
        asText(payload.reason_label) ??
        (reasonId ? lookups.lostReasons?.[reasonId]?.label : undefined) ??
        fallback?.reasonLabel ??
        ptBR.contacts.activity.unknown;
      const reasonKind =
        asText(payload.reason_kind) ??
        (reasonId ? lookups.lostReasons?.[reasonId]?.systemKind : undefined) ??
        fallback?.reasonKind;
      const comment = asText(
        payloadValue(payload, 'comment', fallback?.comment),
      );
      const expectedPrice = asNumber(
        payloadValue(payload, 'expected_price', fallback?.expectedPrice),
      );
      const where = asText(payloadValue(payload, 'where', fallback?.where));
      const productId = asText(payload.product_id);
      const variantId = asText(payload.variant_id);
      const productLabel =
        asText(payload.product_label) ??
        (productId ? lookups.products?.[productId] : undefined) ??
        fallback?.productLabel;
      const variantColor =
        asText(payload.variant_color) ??
        (variantId ? lookups.variants?.[variantId] : undefined) ??
        fallback?.variantColor;
      const backInStockAlert = payloadValue(
        payload,
        'back_in_stock_alert',
        fallback?.backInStockAlert,
      );
      const recoveryDate = formatDateOnly(
        payloadValue(payload, 'recovery_date', fallback?.recoveryDate),
      );
      const details: string[] = [];
      if (comment) details.push(comment);
      if (reasonKind === 'price' && expectedPrice !== undefined) {
        details.push(`esperava ${formatCurrencyBRL(expectedPrice)}`);
      }
      if (reasonKind === 'bought_elsewhere' && where) {
        details.push(`comprou em ${where}`);
      }
      if (reasonKind === 'unavailable' && productLabel) {
        const variant = [productLabel, variantColor].filter(Boolean).join(' ');
        details.push(
          backInStockAlert === true
            ? `${variant} · avisar quando voltar`
            : variant,
        );
      }
      if (recoveryDate) details.push(`retomar em ${recoveryDate}`);
      return {
        title: `Marcado como perdido: ${reasonLabel}`,
        ...(details.length > 0 ? { detail: details.join(' · ') } : {}),
      };
    }
    case 'task_created':
    case 'task_done': {
      const taskTitle = asText(payload.title);
      return {
        title,
        ...(taskTitle ? { detail: taskTitle } : {}),
      };
    }
    case 'cadence_started':
    case 'auto_lost':
      return { title };
    case 'cadence_stopped': {
      const reason = asText(payload.reason);
      const reasonLabels: Record<string, string> = {
        reply: 'cliente respondeu',
        paused: 'pausado',
        opt_out: 'opt-out',
        ineligible: 'não elegível',
        no_lost_reason: 'sem motivo de perda disponível',
      };
      return {
        title: `${title}: ${reason ? (reasonLabels[reason] ?? ptBR.contacts.activity.unknown) : ptBR.contacts.activity.unknown}`,
      };
    }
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
