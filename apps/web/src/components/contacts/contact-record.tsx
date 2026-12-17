'use client';

import {
  ArrowRight,
  Ban,
  Bot,
  CalendarDays,
  Check,
  CheckSquare,
  Inbox,
  Pencil,
  PencilLine,
  Star,
  StickyNote,
  Trophy,
  UserRound,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { formatCurrencyBRL, formatDateBR, formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { WonDialog } from '@/components/pipeline/won-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DemoBadge } from '@/components/ui/demo-badge';
import { Chip } from '@/components/ui/chip';
import { Tag } from '@/components/ui/tag';
import { ContactNextVisitCard } from '@/components/visits/contact-next-visit-card';
import { ContactTasksCard } from '@/components/tasks/contact-tasks-card';
import { AutomationsPauseControl } from '@/components/contacts/automations-pause-control';
import { AnonymizeContactDialog } from '@/components/contacts/anonymize-contact-dialog';
import {
  ContactAssigneeControl,
  ContactNoteForm,
  ContactStageForm,
  ContactTagEditor,
} from '@/components/contacts/contact-controls';
import {
  ContactForm,
  type ContactFormProduct,
  type ContactFormProfile,
  type ContactFormSourceDetail,
  type ContactFormStage,
  type ContactFormTag,
} from '@/components/contacts/contact-form';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  actorLabel,
  describeActivity,
  type ActivityLookups,
} from '@/lib/contacts/activities';
import type { FormActionState } from '@/lib/forms';
import type {
  PipelineCardData,
  PipelineLostReasonOption,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';
import type { ContactTaskSummary } from '@/lib/tasks/page-data';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import { saoPauloToday } from '@/lib/pipeline/board';
import { ptBR } from '@/lib/i18n/pt-BR';

type ContactRow = Database['public']['Tables']['contacts']['Row'];
type ActivityRow = Database['public']['Tables']['activities']['Row'];
type SaleRow = Database['public']['Tables']['sales']['Row'];
type ContactActivity = Pick<
  ActivityRow,
  'id' | 'type' | 'payload' | 'actor_kind' | 'actor_id' | 'created_at'
>;
type ContactSale = Pick<
  SaleRow,
  | 'id'
  | 'product_id'
  | 'variant_id'
  | 'value'
  | 'payment_method'
  | 'down_payment'
  | 'installments'
  | 'delivery_type'
  | 'delivery_date'
  | 'note'
  | 'sold_at'
  | 'reverted_at'
> & {
  productLabel: string | null;
  variantColor: string | null;
};
type StageOption = ContactFormStage & {
  phase: Database['public']['Enums']['pipeline_phase'];
  position: number;
  active: boolean;
};
type ContactFormAction = (
  previousState: FormActionState,
  formData: FormData,
) => Promise<FormActionState>;

type HistoryFilter = 'all' | 'messages' | 'stages' | 'tasks';

type ContactRecordProps = {
  contact: ContactRow;
  activities: ContactActivity[];
  activityLookups: ActivityLookups;
  stages: StageOption[];
  products: PipelineProductOption[];
  formProducts: ContactFormProduct[];
  lostReasons: PipelineLostReasonOption[];
  currentLostReason: Pick<
    PipelineLostReasonOption,
    'label' | 'system_kind'
  > | null;
  currentLostVariant: { productLabel: string; color: string } | null;
  profiles: ContactFormProfile[];
  sourceDetails: ContactFormSourceDetail[];
  currentTags: ContactFormTag[];
  availableTags: ContactFormTag[];
  sales: ContactSale[];
  salesConversationId: string | null;
  visitDialogData: VisitDialogData;
  nextVisit: AgendaVisit | null;
  contactTasks: ContactTaskSummary;
  canReassign: boolean;
  canClaim: boolean;
  canAnonymize: boolean;
  updateAction: ContactFormAction;
  loadError: boolean;
  showTagsNotice: boolean;
};

type StageStep = {
  id: string;
  name: string;
  phase: StageOption['phase'];
  position: number;
  system_kind: StageOption['system_kind'];
};

function activityPayload(value: unknown) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function paymentMethodLabel(value: SaleRow['payment_method'] | null) {
  if (value === 'credit_card') return 'Cartão de crédito';
  if (value === 'down_payment_card') return 'Entrada + cartão';
  if (value === 'pix') return 'Pix';
  if (value === 'cash') return 'Dinheiro';
  return '—';
}

function deliveryTypeLabel(value: SaleRow['delivery_type'] | null) {
  if (value === 'store_pickup') return 'Retirada na loja';
  if (value === 'home_delivery') return 'Entrega em casa';
  return '—';
}

function formatDateOnly(value: string | null) {
  if (!value) return '—';
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '—';
}

function dayKey(value: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(value);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function activityTimeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const activityDay = dayKey(date);
  const today = dayKey(new Date());
  const todayValue = Date.parse(`${today}T00:00:00Z`);
  const activityValue = Date.parse(`${activityDay}T00:00:00Z`);
  const daysAgo = Math.floor((todayValue - activityValue) / 86_400_000);
  const dayLabel =
    daysAgo === 0
      ? 'Hoje'
      : daysAgo === 1
        ? 'Ontem'
        : new Intl.DateTimeFormat('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            timeZone: 'America/Sao_Paulo',
          }).format(date);
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Sao_Paulo',
  }).format(date);

  return `${dayLabel}, ${time}`;
}

function sourceTypeLabel(value: string | null) {
  if (value === 'seeds' || value === 'nets' || value === 'spears') {
    return ptBR.settings.sources.groups[value];
  }
  return '—';
}

function formatAssigneeLabel(
  contact: ContactRow,
  profileNames: ReadonlyMap<string, string>,
) {
  if (contact.assignee_kind === 'ai') return 'IA Z-Thor';
  if (contact.assignee_kind === 'none') return ptBR.contacts.fields.noAssignee;
  return contact.assignee_user_id
    ? (profileNames.get(contact.assignee_user_id) ?? ptBR.contacts.unknown)
    : ptBR.contacts.unknown;
}

function orderedStages(stages: StageOption[]): StageStep[] {
  const openStages = stages
    .filter(
      (stage) =>
        stage.active &&
        stage.system_kind !== 'won' &&
        stage.system_kind !== 'lost',
    )
    .sort(
      (first, second) =>
        first.phase.localeCompare(second.phase) ||
        first.position - second.position,
    );
  const wonStage = stages.find((stage) => stage.system_kind === 'won');

  return [...openStages, ...(wonStage ? [wonStage] : [])];
}

export function ContactStageStepper({
  stages,
  selectedStageId,
  lostReasonLabel,
  handoffAt,
  isLost,
}: {
  stages: StageOption[];
  selectedStageId: string | null;
  lostReasonLabel: string | null;
  handoffAt: string | null;
  isLost: boolean;
}) {
  const steps = orderedStages(stages);
  const currentIndex = steps.findIndex(({ id }) => id === selectedStageId);
  const handoffLabel = handoffAt
    ? new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        month: '2-digit',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date(handoffAt))
    : null;

  return (
    <Card className="border-fio bg-branco p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          Etapas do negócio
        </h2>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {isLost ? (
            <Badge className="border-alerta/20 bg-alerta/8 text-alerta">
              Perdido · {lostReasonLabel ?? '—'}
            </Badge>
          ) : null}
          {handoffLabel ? (
            <p className="text-size-caption text-texto2">
              Pré-vendas concluída pela IA em {handoffLabel}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex items-center">
        {steps.map((stage, index) => {
          const state =
            index < currentIndex
              ? 'done'
              : index === currentIndex
                ? 'current'
                : 'upcoming';
          return (
            <div className="flex min-w-0 flex-1 items-center" key={stage.id}>
              <div
                className="flex min-w-0 items-center gap-1.5"
                data-step-state={state}
              >
                <span
                  aria-label={
                    state === 'done'
                      ? 'Concluída'
                      : state === 'current'
                        ? 'Etapa atual'
                        : `${index + 1}`
                  }
                  className={[
                    'inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-size-caption',
                    state === 'done'
                      ? 'border-marinho bg-marinho text-branco'
                      : state === 'current'
                        ? 'border-2 border-marinho bg-branco'
                        : 'border-fio bg-branco text-texto2',
                  ].join(' ')}
                >
                  {state === 'done' ? (
                    <Check aria-hidden="true" size={12} strokeWidth={3} />
                  ) : state === 'current' ? (
                    <span className="size-2 rounded-full bg-verde" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={[
                    'min-w-0 text-size-label font-medium leading-tight',
                    state === 'current'
                      ? 'text-marinho'
                      : state === 'upcoming'
                        ? 'text-texto2'
                        : 'text-marinho',
                  ].join(' ')}
                >
                  {stage.name}
                </span>
              </div>
              {index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={[
                    'mx-2 h-px min-w-2 flex-1',
                    index < currentIndex ? 'bg-marinho' : 'bg-fio',
                  ].join(' ')}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function RecordRow({
  label,
  children,
  valueClassName = '',
}: {
  label: string;
  children: ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="grid grid-cols-contact-history items-start gap-2 text-size-label">
      <span className="text-texto2">{label}</span>
      <div
        className={`min-w-0 break-words text-right text-marinho ${valueClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

function iconForActivity(type: ContactActivity['type']): LucideIcon {
  switch (type) {
    case 'created':
      return Star;
    case 'stage_changed':
      return ArrowRight;
    case 'won':
      return Trophy;
    case 'lost':
      return XCircle;
    case 'assigned':
    case 'ai_paused':
      return UserRound;
    case 'ai_resumed':
    case 'ai_handoff':
      return Bot;
    case 'inbox_changed':
      return Inbox;
    case 'field_changed':
      return PencilLine;
    case 'opt_out':
      return Ban;
    case 'visit_scheduled':
    case 'visit_confirmed':
    case 'visit_attended':
    case 'visit_no_show':
    case 'visit_cancelled':
      return CalendarDays;
    case 'task_created':
    case 'task_done':
    case 'cadence_started':
    case 'cadence_stopped':
      return CheckSquare;
    case 'auto_lost':
      return XCircle;
    case 'note':
      return StickyNote;
  }
}

function matchesHistoryFilter(
  activity: ContactActivity,
  filter: HistoryFilter,
) {
  if (filter === 'all') return true;
  if (filter === 'stages') {
    return [
      'created',
      'stage_changed',
      'won',
      'lost',
      'auto_lost',
      'assigned',
      'ai_handoff',
    ].includes(activity.type);
  }
  if (filter === 'messages') {
    return ['ai_paused', 'ai_resumed', 'inbox_changed', 'opt_out'].includes(
      activity.type,
    );
  }
  return (
    activity.type.startsWith('task_') ||
    activity.type.startsWith('visit_') ||
    activity.type.startsWith('cadence_')
  );
}

function HistoryCard({
  contactId,
  activities,
  activityLookups,
  latestLostActivityId,
  latestLostFallback,
}: {
  contactId: string;
  activities: ContactActivity[];
  activityLookups: ActivityLookups;
  latestLostActivityId: number | null;
  latestLostFallback: ActivityLookups['lostFallback'];
}) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const visibleActivities = activities.filter((activity) =>
    matchesHistoryFilter(activity, filter),
  );
  const filters: { id: HistoryFilter; label: string }[] = [
    { id: 'all', label: 'Tudo' },
    { id: 'messages', label: 'Mensagens' },
    { id: 'stages', label: 'Etapas' },
    { id: 'tasks', label: 'Tarefas' },
  ];

  return (
    <Card className="border-fio bg-branco">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          Histórico
        </h2>
        <div aria-label="Filtrar histórico" className="flex flex-wrap gap-1.5">
          {filters.map((option) => (
            <Chip
              key={option.id}
              onClick={() => setFilter(option.id)}
              selected={filter === option.id}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="space-y-4 p-5 pt-4">
        <ContactNoteForm compact contactId={contactId} />
        {visibleActivities.length === 0 ? (
          <p className="py-4 text-center text-size-label text-texto2">
            {filter === 'tasks'
              ? 'Nenhuma tarefa ainda.'
              : ptBR.contacts.noHistory}
          </p>
        ) : (
          <ol className="space-y-4">
            {visibleActivities.map((activity, index) => {
              const Icon = iconForActivity(activity.type);
              const description = describeActivity(activity, {
                ...activityLookups,
                ...(activity.id === latestLostActivityId && latestLostFallback
                  ? { lostFallback: latestLostFallback }
                  : {}),
              });
              const actor =
                activity.actor_kind === 'system'
                  ? null
                  : actorLabel(activity, activityLookups);
              const detail = [description.detail, actor ? `por ${actor}` : null]
                .filter(Boolean)
                .join(' · ');

              return (
                <li
                  className="relative grid grid-cols-icon-label gap-x-3"
                  key={activity.id}
                >
                  {index < visibleActivities.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-4 left-conversation-progress-left top-7 border-l border-fio"
                    />
                  ) : null}
                  <span className="z-10 inline-flex size-7 items-center justify-center rounded-full bg-fundo text-marinho">
                    <Icon aria-hidden="true" size={14} strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <h3 className="text-size-label font-semibold text-marinho">
                        {description.title}
                      </h3>
                      <time
                        className="shrink-0 text-size-caption text-texto2"
                        dateTime={activity.created_at}
                      >
                        {activityTimeLabel(activity.created_at)}
                      </time>
                    </div>
                    {detail ? (
                      <p className="mt-1 whitespace-pre-wrap text-size-caption text-texto2">
                        {detail}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}

function ContactBusinessCard({
  contact,
  stages,
  reason,
  variant,
  sale,
}: {
  contact: ContactRow;
  stages: StageOption[];
  reason: Pick<PipelineLostReasonOption, 'label' | 'system_kind'> | null;
  variant: { productLabel: string; color: string } | null;
  sale: ContactSale | null;
}) {
  const isWon =
    stages.find(({ id }) => id === contact.stage_id)?.system_kind === 'won';
  const isLost =
    stages.find(({ id }) => id === contact.stage_id)?.system_kind === 'lost';
  const isOverdue =
    isLost &&
    contact.recovery_date !== null &&
    contact.recovery_date < saoPauloToday();

  return (
    <Card className="border-fio bg-branco p-5">
      <h2 className="text-size-card-subtitle font-semibold text-marinho">
        Negócio
      </h2>
      <div className="mt-4 space-y-3">
        {isWon && sale ? (
          <>
            <RecordRow label="Modelo">{sale.productLabel ?? '—'}</RecordRow>
            <RecordRow label="Cor">{sale.variantColor ?? '—'}</RecordRow>
            <RecordRow label="Valor">
              {formatCurrencyBRL(Number(sale.value))}
            </RecordRow>
            <RecordRow label="Forma de pagamento">
              {paymentMethodLabel(sale.payment_method)}
            </RecordRow>
            <RecordRow label="Parcelas">
              {sale.installments ? `${sale.installments}x` : '—'}
            </RecordRow>
            <RecordRow label="Entrada">
              {sale.down_payment === null
                ? '—'
                : formatCurrencyBRL(Number(sale.down_payment))}
            </RecordRow>
            <RecordRow label="Entrega">
              {deliveryTypeLabel(sale.delivery_type)}
            </RecordRow>
            <RecordRow label="Data da entrega">
              {formatDateOnly(sale.delivery_date)}
            </RecordRow>
            <RecordRow label="Observação">{sale.note || '—'}</RecordRow>
          </>
        ) : isWon ? (
          <p className="text-size-label text-texto2">
            Nenhum registro de venda encontrado.
          </p>
        ) : isLost ? (
          <>
            <RecordRow label="Motivo">{reason?.label ?? '—'}</RecordRow>
            <RecordRow label="Comentário">
              {contact.lost_comment ?? '—'}
            </RecordRow>
            {reason?.system_kind === 'price' ? (
              <RecordRow label="Preço esperado">
                {contact.lost_expected_price === null
                  ? '—'
                  : formatCurrencyBRL(Number(contact.lost_expected_price))}
              </RecordRow>
            ) : reason?.system_kind === 'bought_elsewhere' ? (
              <RecordRow label="Comprou em">
                {contact.lost_where ?? '—'}
              </RecordRow>
            ) : reason?.system_kind === 'unavailable' ? (
              <>
                <RecordRow label="Modelo e cor desejados">
                  {variant ? `${variant.productLabel} ${variant.color}` : '—'}
                </RecordRow>
                <RecordRow label="Avisar quando voltar">
                  {contact.lost_back_in_stock_alert ? 'Sim' : 'Não'}
                </RecordRow>
              </>
            ) : null}
            <RecordRow
              label="Retomar em"
              valueClassName={isOverdue ? 'font-semibold text-alerta' : ''}
            >
              {formatDateOnly(contact.recovery_date)}
              {isOverdue ? ' · atrasado' : ''}
            </RecordRow>
          </>
        ) : null}
      </div>
      {!isWon ? (
        <div className="mt-5 border-t border-fio pt-4">
          <h3 className="mb-3 text-size-label font-medium text-marinho">
            Etapa
          </h3>
          <ContactStageForm
            compact
            contactId={contact.id}
            stageId={contact.stage_id}
            stages={stages}
          />
        </div>
      ) : null}
    </Card>
  );
}

export function ContactRecord({
  contact,
  activities,
  activityLookups,
  stages,
  products,
  formProducts,
  lostReasons,
  currentLostReason,
  currentLostVariant,
  profiles,
  sourceDetails,
  currentTags,
  availableTags,
  sales,
  salesConversationId,
  visitDialogData,
  nextVisit,
  contactTasks,
  canReassign,
  canClaim,
  canAnonymize,
  updateAction,
  loadError,
  showTagsNotice,
}: ContactRecordProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [wonOpen, setWonOpen] = useState(false);

  if (contact.anonymized_at) {
    return (
      <div className="mx-auto max-w-contact-record space-y-4">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-size-label text-texto2"
        >
          <Link className="hover:text-marinho" href="/contatos">
            Contatos
          </Link>
          <span aria-hidden="true">/</span>
          <span>{ptBR.contacts.anonymize.label}</span>
        </nav>
        <Card className="border-fio bg-branco p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-marinho">
              {ptBR.contacts.anonymize.label}
            </h1>
            <Badge className="border-fio bg-fundo text-texto2">
              {ptBR.contacts.anonymize.dateBadge(
                formatDateBR(contact.anonymized_at),
              )}
            </Badge>
          </div>
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {ptBR.contacts.anonymize.emptyCards.map((title) => (
            <Card className="border-fio bg-branco p-5" key={title}>
              <h2 className="text-size-card-subtitle font-semibold text-marinho">
                {title}
              </h2>
              <p className="mt-3 text-size-label text-texto2">
                {ptBR.contacts.anonymize.emptyState}
              </p>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const currentStage = stages.find(({ id }) => id === contact.stage_id) ?? null;
  const isWon = currentStage?.system_kind === 'won';
  const isLost = currentStage?.system_kind === 'lost';
  const latestLostActivity =
    activities.find(({ type }) => type === 'lost') ?? null;
  const latestStageActivity =
    activities.find(({ type }) => type === 'stage_changed') ?? null;
  const latestStagePayload = activityPayload(latestStageActivity?.payload);
  const latestLostPayload = activityPayload(latestLostActivity?.payload);
  const selectedStageId = isLost
    ? typeof latestStagePayload.from_stage_id === 'string'
      ? latestStagePayload.from_stage_id
      : null
    : isWon
      ? (currentStage?.id ?? null)
      : contact.stage_id;
  const lostReason =
    lostReasons.find(({ id }) => id === contact.lost_reason_id) ??
    currentLostReason;
  const lostReasonLabel =
    lostReason?.label ??
    (typeof latestLostPayload.reason_label === 'string'
      ? latestLostPayload.reason_label
      : null);
  const profileNames = new Map(
    profiles.map((profile) => [profile.id, profile.full_name] as const),
  );
  const assigneeLabel = formatAssigneeLabel(contact, profileNames);
  const product =
    formProducts.find(({ id }) => id === contact.model_interest_id) ?? null;
  const sourceDetail =
    sourceDetails.find(({ id }) => id === contact.source_detail_id) ?? null;
  const sourceLabel =
    sourceDetail?.label ?? sourceTypeLabel(contact.source_type);
  const sourceType = sourceTypeLabel(contact.source_type);
  const firstSale = sales.filter((sale) => sale.reverted_at === null).at(-1);
  const fallback = {
    reasonLabel:
      lostReason?.label ??
      (typeof latestLostPayload.reason_label === 'string'
        ? latestLostPayload.reason_label
        : null),
    reasonKind:
      lostReason?.system_kind ??
      (typeof latestLostPayload.reason_kind === 'string'
        ? latestLostPayload.reason_kind
        : null),
    comment: contact.lost_comment,
    expectedPrice:
      contact.lost_expected_price === null
        ? null
        : Number(contact.lost_expected_price),
    where: contact.lost_where,
    productLabel: currentLostVariant?.productLabel ?? null,
    variantColor: currentLostVariant?.color ?? null,
    backInStockAlert: contact.lost_back_in_stock_alert,
    recoveryDate: contact.recovery_date,
  };
  const latestSale =
    sales.find(({ reverted_at }) => reverted_at === null) ?? null;
  const wonLabel = latestSale
    ? `Ganho em ${formatDateBR(latestSale.sold_at)}`
    : 'Ganho';
  const hadAI =
    contact.assignee_kind === 'ai' ||
    contact.handoff_at !== null ||
    activities.some((activity) => {
      if (activity.type === 'ai_handoff') return true;
      if (activity.type !== 'assigned') return false;
      const payload = activityPayload(activity.payload);
      return payload.from_kind === 'ai' || payload.to_kind === 'ai';
    });
  const contactName =
    contact.name ??
    (contact.phone_e164
      ? formatPhoneBR(contact.phone_e164)
      : ptBR.contacts.unknown);
  const createdLabel = formatDateBR(contact.created_at);
  const meta = [
    contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : null,
    contact.city,
    `${contact.status === 'customer' ? 'Cliente' : 'Lead'} desde ${
      contact.status === 'customer' && firstSale
        ? formatDateBR(firstSale.sold_at)
        : createdLabel
    }`,
  ].filter(Boolean);
  const dialogContact: PipelineCardData = {
    id: contact.id,
    isDemo: contact.is_demo,
    name: contactName,
    phone: contact.phone_e164,
    stageId: contact.stage_id ?? '',
    stageEnteredAt: contact.stage_entered_at,
    assigneeKind: contact.assignee_kind,
    assigneeName:
      contact.assignee_user_id === null
        ? null
        : (profileNames.get(contact.assignee_user_id) ?? null),
    sourceLabel,
    modelId: contact.model_interest_id,
    model: product?.model ?? null,
    conversation: null,
  };
  const updateContact = async (
    previousState: FormActionState,
    formData: FormData,
  ) => {
    const result = await updateAction(previousState, formData);
    if (result?.ok) setEditing(false);
    return result;
  };

  return (
    <div className="mx-auto max-w-contact-record space-y-4">
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-size-label text-texto2"
      >
        <Link className="hover:text-marinho" href="/contatos">
          Contatos
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate">{contactName}</span>
      </nav>

      {showTagsNotice ? (
        <Card
          className="border-atencao/20 bg-atencao/8 p-4 text-sm text-atencao"
          role="status"
        >
          {ptBR.contacts.notices.tagsNotAdded}
        </Card>
      ) : null}
      {loadError ? (
        <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
          {ptBR.contacts.errors.loadHistory}
        </Card>
      ) : null}

      <Card className="flex flex-wrap items-center justify-between gap-5 border-fio bg-branco p-5 xl:p-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <Avatar className="text-base" name={contactName} size={64} />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 break-words text-2xl font-bold text-marinho">
              {contactName}
              {contact.is_demo ? <DemoBadge /> : null}
            </h1>
            <p className="mt-1 text-size-label text-texto2">
              {meta.join(' · ')}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {currentStage ? <Tag>{currentStage.name}</Tag> : null}
              {product ? <Tag>{product.model}</Tag> : null}
              {sourceLabel !== '—' ? <Tag>{sourceLabel}</Tag> : null}
              {contact.opt_out ? (
                <Badge className="border-alerta/20 bg-alerta/8 text-alerta">
                  Não quer receber mensagens
                </Badge>
              ) : null}
              {isWon ? <Tag>{wonLabel}</Tag> : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {salesConversationId ? (
            <Button asChild variant="secondary">
              <Link href={`/conversas?c=${salesConversationId}`}>
                Abrir conversa
              </Link>
            </Button>
          ) : null}
          {!isWon && !isLost ? (
            <Button
              onClick={() => setLostOpen(true)}
              type="button"
              variant="secondary"
            >
              Marcar como perdido
            </Button>
          ) : null}
          {!isWon ? (
            <Button
              onClick={() => setWonOpen(true)}
              type="button"
              variant="primary"
            >
              Marcar como ganho
            </Button>
          ) : null}
        </div>
      </Card>

      <ContactStageStepper
        handoffAt={contact.handoff_at}
        isLost={isLost}
        lostReasonLabel={lostReasonLabel}
        selectedStageId={selectedStageId}
        stages={stages}
      />

      <div className="grid items-start gap-4 xl:grid-cols-contact-record">
        <div className="space-y-4">
          <Card className="border-fio bg-branco p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-size-card-subtitle font-semibold text-marinho">
                Dados
              </h2>
              <Button
                aria-label="Editar contato"
                className="size-8"
                onClick={() => setEditing(true)}
                iconOnly={Pencil}
                type="button"
                variant="ghost"
              />
            </div>
            <div className="space-y-3">
              <RecordRow label="Telefone">
                {contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : '—'}
              </RecordRow>
              <RecordRow label="Cidade">{contact.city ?? '—'}</RecordRow>
              <RecordRow label="Origem">{sourceDetail?.label ?? '—'}</RecordRow>
              <RecordRow label="Tipo de origem">{sourceType}</RecordRow>
              <RecordRow label="Responsável">
                <ContactAssigneeControl
                  assigneeLabel={assigneeLabel}
                  assigneeUserId={contact.assignee_user_id}
                  canClaim={canClaim}
                  canReassign={canReassign}
                  compact
                  contactId={contact.id}
                  onUpdated={() => router.refresh()}
                  profiles={profiles}
                />
              </RecordRow>
              <RecordRow label="Pré-vendas">
                {hadAI ? 'IA Z-Thor' : '—'}
              </RecordRow>
              <AutomationsPauseControl
                contactId={contact.id}
                onUpdated={() => router.refresh()}
                paused={contact.automations_paused}
              />
              {canAnonymize ? (
                <div className="border-t border-fio pt-3">
                  <AnonymizeContactDialog contactId={contact.id} />
                </div>
              ) : null}
            </div>
          </Card>

          <Card className="border-fio bg-branco p-5">
            <h2 className="text-size-card-subtitle font-semibold text-marinho">
              Interesse
            </h2>
            <div className="mt-4 space-y-3">
              <RecordRow label="Modelo">
                {product
                  ? [product.brand, product.model, product.version]
                      .filter(Boolean)
                      .join(' ')
                  : '—'}
              </RecordRow>
              {contact.notes ? (
                <p className="whitespace-pre-wrap text-size-label text-marinho">
                  {contact.notes}
                </p>
              ) : null}
            </div>
            <div className="mt-4">
              <ContactTagEditor
                availableTags={availableTags}
                compact
                contactId={contact.id}
                currentTags={currentTags}
              />
            </div>
          </Card>
        </div>

        <HistoryCard
          activities={activities}
          activityLookups={activityLookups}
          contactId={contact.id}
          latestLostActivityId={latestLostActivity?.id ?? null}
          latestLostFallback={fallback}
        />

        <div className="space-y-4">
          <ContactNextVisitCard
            canSchedule={!isWon}
            contact={{
              id: contact.id,
              name: contact.name,
              phone: contact.phone_e164,
              modelInterestId: contact.model_interest_id,
              assigneeUserId: contact.assignee_user_id,
              assigneeName: contact.assignee_user_id
                ? (profileNames.get(contact.assignee_user_id) ?? null)
                : null,
            }}
            data={visitDialogData}
            visit={nextVisit}
          />
          <ContactTasksCard
            contact={{
              id: contact.id,
              name: contact.name,
              phone: contact.phone_e164,
              modelInterestId: contact.model_interest_id,
              assigneeUserId: contact.assignee_user_id,
              assigneeName: contact.assignee_user_id
                ? (profileNames.get(contact.assignee_user_id) ?? null)
                : null,
            }}
            data={visitDialogData}
            tasks={contactTasks}
          />
          <ContactBusinessCard
            contact={contact}
            reason={lostReason}
            sale={latestSale}
            stages={stages}
            variant={
              currentLostVariant
                ? {
                    productLabel: currentLostVariant.productLabel,
                    color: currentLostVariant.color,
                  }
                : null
            }
          />
        </div>
      </div>

      <Sheet onOpenChange={setEditing} open={editing}>
        <SheetContent
          className="w-full overflow-y-auto p-6 sm:w-ai-form sm:max-w-viewport-drawer"
          closeLabel="Fechar edição do contato"
          side="right"
        >
          <div className="mb-5 pr-10">
            <SheetTitle>Editar contato</SheetTitle>
            <SheetDescription>{contactName}</SheetDescription>
          </div>
          <ContactForm
            action={updateContact}
            editing
            initial={contact}
            products={formProducts}
            profiles={profiles}
            sourceDetails={sourceDetails}
            stages={stages}
            submitLabel={ptBR.contacts.fields.saveChanges}
          />
        </SheetContent>
      </Sheet>

      {lostOpen ? (
        <LostDialog
          contact={dialogContact}
          onOpenChange={setLostOpen}
          onSuccess={() => {
            setLostOpen(false);
            router.refresh();
          }}
          open
          products={products}
          reasons={lostReasons}
        />
      ) : null}
      {wonOpen ? (
        <WonDialog
          contact={dialogContact}
          onOpenChange={setWonOpen}
          onSuccess={() => {
            setWonOpen(false);
            router.refresh();
          }}
          open
          products={products}
        />
      ) : null}
    </div>
  );
}
