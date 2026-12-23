'use client';

import {
  ArrowRight,
  Ban,
  Bot,
  CalendarDays,
  Check,
  CheckSquare,
  Inbox,
  MoreHorizontal,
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
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { formatCurrencyBRL, formatDateBR, formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { WonDialog } from '@/components/pipeline/won-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DemoBadge } from '@/components/ui/demo-badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Chip } from '@/components/ui/chip';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Tag } from '@/components/ui/tag';
import { ContactNextVisitCard } from '@/components/visits/contact-next-visit-card';
import { ContactTasksCard } from '@/components/tasks/contact-tasks-card';
import { AutomationsPauseControl } from '@/components/contacts/automations-pause-control';
import { AnonymizeContactDialog } from '@/components/contacts/anonymize-contact-dialog';
import { DeleteContactDialog } from '@/components/contacts/delete-contact-dialog';
import {
  ContactAssigneeControl,
  ContactNoteForm,
  ContactTagEditor,
} from '@/components/contacts/contact-controls';
import { updateContactStageAction } from '@/app/(app)/contatos/actions';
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
import { handoffReasonLabel } from '@/lib/contacts/handoff-reason-label';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';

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
  canScheduleUnassigned?: boolean;
  canAnonymize: boolean;
  canDelete: boolean;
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

function paymentMethodLabel(
  value: SaleRow['payment_method'] | null,
  lookup: ActivityLookups['paymentMethods'],
) {
  if (!value) return '—';
  return lookup?.[value] ?? value;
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

const cardTitleClass = 'text-size-body font-semibold text-marinho';

export function ContactStageStepper({
  stages,
  selectedStageId,
  lostReasonLabel,
  handoffAt,
  isLost,
  currentStageId,
  disabled = false,
  onSelectStage,
}: {
  stages: StageOption[];
  selectedStageId: string | null;
  lostReasonLabel: string | null;
  handoffAt: string | null;
  isLost: boolean;
  /** The contact's real stage (differs from `selectedStageId` when lost). */
  currentStageId?: string | null;
  disabled?: boolean;
  /** When set, every step except the current one becomes a button. */
  onSelectStage?: (stage: StageStep) => void;
}) {
  const steps = orderedStages(stages);
  const currentIndex = steps.findIndex(({ id }) => id === selectedStageId);
  const stepsScrollRef = useRef<HTMLDivElement>(null);

  // Keep the current step in view when the row scrolls on a phone.
  useEffect(() => {
    const scroller = stepsScrollRef.current;
    const current = scroller?.querySelector<HTMLElement>(
      '[aria-current="step"]',
    );
    if (!scroller || !current) return;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    const offset =
      current.getBoundingClientRect().left -
      scroller.getBoundingClientRect().left +
      scroller.scrollLeft;
    scroller.scrollLeft = Math.max(
      0,
      offset - (scroller.clientWidth - current.offsetWidth) / 2,
    );
  }, [currentIndex]);
  const realStageId =
    currentStageId === undefined ? selectedStageId : currentStageId;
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
    <Card className="px-6 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-size-label font-semibold text-marinho">
          {ptBR.contacts.record.stageSteps}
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
      {/* On narrow screens the steps scroll sideways instead of overlapping;
          the row runs to the card edges so the next step peeks out. */}
      <div
        className="-mx-6 mt-3 overflow-x-auto px-6 pb-1"
        data-slot="stage-steps-scroll"
        ref={stepsScrollRef}
      >
        <ol
          aria-label={ptBR.contacts.record.stageSteps}
          className="flex w-max min-w-full items-center"
        >
          {steps.map((stage, index) => {
            const state =
              index < currentIndex
                ? 'done'
                : index === currentIndex
                  ? 'current'
                  : 'upcoming';
            const isLast = index === steps.length - 1;
            const interactive =
              onSelectStage !== undefined && stage.id !== realStageId;
            const content = (
              <>
                <span
                  aria-label={
                    interactive
                      ? undefined
                      : state === 'done'
                        ? 'Concluída'
                        : state === 'current'
                          ? 'Etapa atual'
                          : `${index + 1}`
                  }
                  aria-hidden={interactive ? true : undefined}
                  className={cn(
                    'inline-flex size-5.5 shrink-0 items-center justify-center rounded-full border text-size-caption',
                    state === 'done'
                      ? 'border-marinho bg-marinho text-branco'
                      : state === 'current'
                        ? 'border-2 border-marinho bg-branco'
                        : 'border-fio bg-branco text-texto2',
                  )}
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
                  className={cn(
                    'min-w-0 whitespace-nowrap text-size-label font-medium leading-tight',
                    state === 'current'
                      ? 'font-semibold text-marinho'
                      : state === 'upcoming'
                        ? 'text-texto2'
                        : 'text-marinho',
                  )}
                >
                  {stage.name}
                </span>
              </>
            );

            return (
              <li
                aria-current={state === 'current' ? 'step' : undefined}
                className={cn(
                  'flex min-w-0 items-center',
                  isLast ? 'shrink-0' : 'flex-1',
                )}
                key={stage.id}
              >
                {interactive ? (
                  <button
                    aria-label={ptBR.contacts.record.moveToStage(stage.name)}
                    className="-mx-1.5 -my-1 flex min-w-0 items-center gap-1.5 rounded-control px-1.5 py-1 transition-colors hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-60"
                    data-step-state={state}
                    disabled={disabled}
                    onClick={() => onSelectStage(stage)}
                    title={ptBR.contacts.record.moveToStage(stage.name)}
                    type="button"
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    className="flex min-w-0 items-center gap-1.5"
                    data-step-state={state}
                  >
                    {content}
                  </div>
                )}
                {isLast ? null : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mx-3 min-w-2 flex-1 rounded-full',
                      index < currentIndex ? 'h-0.5 bg-marinho' : 'h-px bg-fio',
                    )}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </Card>
  );
}

const slotLabels = ptBR.aiSettings.testChat.annotations;
const qualificationCopy = ptBR.contacts.record.qualification;
const distanceFormatter = new Intl.NumberFormat('pt-BR');

function capitalizeFirst(value: string) {
  return value
    ? `${value.charAt(0).toLocaleUpperCase('pt-BR')}${value.slice(1)}`
    : value;
}

function labelFrom<T extends string>(
  labels: Record<T, string>,
  value: string | null | undefined,
) {
  if (!value || !Object.hasOwn(labels, value)) return null;
  return capitalizeFirst(labels[value as T]);
}

export function contactQualificationRows(
  contact: Pick<
    ContactRow,
    | 'color_interest'
    | 'daily_distance_km'
    | 'payment_interest'
    | 'purchase_type'
    | 'usage'
  >,
) {
  const payment = (contact.payment_interest ?? [])
    .flatMap((value) =>
      Object.hasOwn(slotLabels.paymentInterestLabels, value)
        ? [
            slotLabels.paymentInterestLabels[
              value as keyof typeof slotLabels.paymentInterestLabels
            ],
          ]
        : [],
    )
    .join(', ');
  const distance = contact.daily_distance_km;
  const rows: { label: string; value: string | null }[] = [
    {
      label: qualificationCopy.color,
      value: contact.color_interest?.trim() || null,
    },
    {
      label: qualificationCopy.usage,
      value: labelFrom(slotLabels.usageLabels, contact.usage),
    },
    {
      label: qualificationCopy.dailyDistance,
      value:
        typeof distance === 'number' && Number.isFinite(distance)
          ? qualificationCopy.dailyDistanceValue.replace(
              '{value}',
              distanceFormatter.format(distance),
            )
          : null,
    },
    {
      label: qualificationCopy.payment,
      value: payment ? capitalizeFirst(payment) : null,
    },
    {
      label: qualificationCopy.purchaseType,
      value: labelFrom(slotLabels.purchaseTypeLabels, contact.purchase_type),
    },
  ];

  return rows.filter((row): row is { label: string; value: string } =>
    Boolean(row.value),
  );
}

export { handoffReasonLabel };

export function inGoianiaLabel(value: boolean | null | undefined) {
  if (value === true) return capitalizeFirst(slotLabels.inGoianiaValues.yes);
  if (value === false) return capitalizeFirst(slotLabels.inGoianiaValues.no);
  return null;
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
    <Card className="px-5 py-4.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={cardTitleClass}>Histórico</h2>
        <div aria-label="Filtrar histórico" className="flex flex-wrap gap-2">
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
      <div className="mt-4">
        <ContactNoteForm compact contactId={contactId} />
      </div>
      {visibleActivities.length === 0 ? (
        <p className="py-6 text-center text-size-label text-texto2">
          {filter === 'tasks'
            ? 'Nenhuma tarefa ainda.'
            : ptBR.contacts.noHistory}
        </p>
      ) : (
        <ol aria-label="Histórico" className="mt-4">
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
            const isLast = index === visibleActivities.length - 1;

            return (
              <li className="flex gap-x-3" key={activity.id}>
                <div className="flex shrink-0 flex-col items-center">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-fundo text-marinho">
                    <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
                  </span>
                  {isLast ? null : (
                    <span
                      aria-hidden="true"
                      className="w-0.5 flex-1 rounded-full bg-fio"
                    />
                  )}
                </div>
                <div
                  className={cn(
                    'min-w-0 flex-1 pt-1.5',
                    isLast ? '' : 'pb-5.5',
                  )}
                >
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
                    <p className="mt-1 whitespace-pre-wrap text-size-label text-texto2">
                      {detail}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

function ContactBusinessCard({
  contact,
  stages,
  reason,
  variant,
  sale,
  paymentMethods,
}: {
  contact: ContactRow;
  stages: StageOption[];
  reason: Pick<PipelineLostReasonOption, 'label' | 'system_kind'> | null;
  variant: { productLabel: string; color: string } | null;
  sale: ContactSale | null;
  paymentMethods: ActivityLookups['paymentMethods'];
}) {
  const isWon =
    stages.find(({ id }) => id === contact.stage_id)?.system_kind === 'won';
  const isLost =
    stages.find(({ id }) => id === contact.stage_id)?.system_kind === 'lost';
  const isOverdue =
    isLost &&
    contact.recovery_date !== null &&
    contact.recovery_date < saoPauloToday();

  if (!isWon && !isLost) return null;

  return (
    <Card className="px-5 py-4.5">
      <h2 className={cardTitleClass}>Negócio</h2>
      <div className="mt-3 space-y-3">
        {isWon && sale ? (
          <>
            <RecordRow label="Modelo">{sale.productLabel ?? '—'}</RecordRow>
            <RecordRow label="Cor">{sale.variantColor ?? '—'}</RecordRow>
            <RecordRow label="Valor">
              {formatCurrencyBRL(Number(sale.value))}
            </RecordRow>
            <RecordRow label="Forma de pagamento">
              {paymentMethodLabel(sale.payment_method, paymentMethods)}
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
  canScheduleUnassigned = false,
  canAnonymize,
  canDelete,
  updateAction,
  loadError,
  showTagsNotice,
}: ContactRecordProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [wonOpen, setWonOpen] = useState(false);
  const [anonymizeOpen, setAnonymizeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [stagePending, startStageTransition] = useTransition();
  // Leaving the lost stage clears the lost reason, comment, expected price and
  // back-in-stock alert, so a lost contact is only moved after confirming.
  const [pendingLostMove, setPendingLostMove] = useState<{
    stageId: string | null;
    stageName: string | null;
  } | null>(null);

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
        <Card className="px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-size-metric font-bold text-marinho">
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
            <Card className="px-5 py-4.5" key={title}>
              <h2 className={cardTitleClass}>{title}</h2>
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
  const qualificationRows = contactQualificationRows(contact);
  const inGoiania = inGoianiaLabel(contact.in_goiania);
  const handoffReason = handoffReasonLabel(contact.handoff_reason);
  const handoffQuestion =
    contact.handoff_reason === 'cannot_answer'
      ? contact.handoff_question?.trim() || null
      : null;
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

  // Same server action and payload as the former stage select: `stage_id`
  // is a stage UUID, or `none` to take the contact out of the funnel.
  function moveToStage(stageId: string | null) {
    const formData = new FormData();
    formData.set('stage_id', stageId ?? 'none');

    startStageTransition(async () => {
      try {
        const state = await updateContactStageAction(
          contact.id,
          null,
          formData,
        );
        if (state?.ok) {
          notify.success(ptBR.contacts.fields.stageSaved);
          router.refresh();
          return;
        }
        notify.error(state?.error ?? ptBR.contacts.errors.stage);
      } catch {
        notify.error(ptBR.contacts.errors.stage);
      }
    });
  }

  function requestMove(stageId: string | null, stageName: string | null) {
    if (isLost) {
      setPendingLostMove({ stageId, stageName });
      return;
    }
    moveToStage(stageId);
  }

  const canRemoveFromPipeline = contact.stage_id !== null && !isWon;
  const hasMoreActions = canRemoveFromPipeline || canAnonymize || canDelete;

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

      <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-6 py-5">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Avatar className="text-size-body" name={contactName} size={60} />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 break-words text-size-metric font-bold text-marinho">
              {contactName}
              {contact.is_demo ? <DemoBadge /> : null}
            </h1>
            <p className="mt-1 text-size-label text-texto2">
              {meta.join(' · ')}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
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
        <div className="flex flex-wrap items-center gap-4">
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
          {hasMoreActions ? (
            <DropdownMenu
              label={ptBR.contacts.record.moreActions}
              trigger={<MoreHorizontal aria-hidden="true" size={18} />}
            >
              {canRemoveFromPipeline ? (
                <DropdownMenuItem
                  disabled={stagePending}
                  onClick={() => requestMove(null, null)}
                >
                  {ptBR.contacts.record.removeFromPipeline}
                </DropdownMenuItem>
              ) : null}
              {canAnonymize ? (
                <DropdownMenuItem
                  destructive
                  onClick={() => setAnonymizeOpen(true)}
                >
                  {ptBR.contacts.anonymize.button}
                </DropdownMenuItem>
              ) : null}
              {canDelete ? (
                <DropdownMenuItem
                  destructive
                  onClick={() => setDeleteOpen(true)}
                >
                  {ptBR.contacts.delete.button}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenu>
          ) : null}
        </div>
      </Card>

      <ContactStageStepper
        currentStageId={contact.stage_id}
        disabled={stagePending}
        handoffAt={contact.handoff_at}
        isLost={isLost}
        lostReasonLabel={lostReasonLabel}
        onSelectStage={
          isWon
            ? undefined
            : (stage) => {
                if (stage.system_kind === 'won') {
                  setWonOpen(true);
                  return;
                }
                requestMove(stage.id, stage.name);
              }
        }
        selectedStageId={selectedStageId}
        stages={stages}
      />

      <Dialog
        onOpenChange={(open) => {
          if (!open) setPendingLostMove(null);
        }}
        open={pendingLostMove !== null}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ptBR.contacts.record.reopenLost.title}</DialogTitle>
            <DialogDescription>
              {ptBR.contacts.record.reopenLost.description}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              onClick={() => setPendingLostMove(null)}
              type="button"
              variant="secondary"
            >
              {ptBR.contacts.record.reopenLost.cancel}
            </Button>
            <Button
              disabled={stagePending}
              onClick={() => {
                if (!pendingLostMove) return;
                moveToStage(pendingLostMove.stageId);
                setPendingLostMove(null);
              }}
              type="button"
              variant="primary"
            >
              {pendingLostMove?.stageName
                ? ptBR.contacts.record.moveToStage(pendingLostMove.stageName)
                : ptBR.contacts.record.removeFromPipeline}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid items-start gap-4 xl:grid-cols-contact-record">
        <div className="space-y-4">
          <Card className="px-5 py-4.5">
            <div className="flex h-5 items-center justify-between gap-2">
              <h2 className={cardTitleClass}>Dados</h2>
              <Button
                aria-label="Editar contato"
                className="-mr-2"
                iconOnly={Pencil}
                onClick={() => setEditing(true)}
                size="sm"
                type="button"
                variant="ghost"
              />
            </div>
            <div className="mt-3 space-y-3">
              <RecordRow label="Telefone">
                {contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : '—'}
              </RecordRow>
              <RecordRow label="Cidade">{contact.city ?? '—'}</RecordRow>
              {inGoiania ? (
                <RecordRow label={qualificationCopy.inGoiania}>
                  {inGoiania}
                </RecordRow>
              ) : null}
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
              {handoffReason ? (
                <RecordRow label={qualificationCopy.handoffReason}>
                  {handoffReason}
                </RecordRow>
              ) : null}
              {handoffQuestion ? (
                <div
                  className="space-y-1 text-size-label"
                  data-slot="handoff-question"
                >
                  <p className="text-texto2">
                    {qualificationCopy.handoffQuestion}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-marinho">
                    {handoffQuestion}
                  </p>
                </div>
              ) : null}
            </div>
            <div className="mt-4 border-t border-fio pt-3">
              <AutomationsPauseControl
                contactId={contact.id}
                onUpdated={() => router.refresh()}
                paused={contact.automations_paused}
              />
            </div>
          </Card>

          <Card className="px-5 py-4.5">
            <h2 className={cardTitleClass}>Interesse</h2>
            <div className="mt-3 space-y-3">
              <RecordRow label="Modelo">
                {product
                  ? [product.brand, product.model, product.version]
                      .filter(Boolean)
                      .join(' ')
                  : '—'}
              </RecordRow>
              {qualificationRows.map((row) => (
                <RecordRow key={row.label} label={row.label}>
                  {row.value}
                </RecordRow>
              ))}
              {contact.notes ? (
                <p className="whitespace-pre-wrap text-size-label text-texto2">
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
            canSchedule={
              !isWon &&
              (contact.assignee_kind === 'user' ||
                canClaim ||
                canReassign ||
                (contact.assignee_kind === 'ai' &&
                  contact.assignee_user_id === null &&
                  canScheduleUnassigned))
            }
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
            paymentMethods={activityLookups.paymentMethods}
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
      {canAnonymize ? (
        <AnonymizeContactDialog
          contactId={contact.id}
          onOpenChange={setAnonymizeOpen}
          open={anonymizeOpen}
        />
      ) : null}
      {canDelete ? (
        <DeleteContactDialog
          contactId={contact.id}
          onOpenChange={setDeleteOpen}
          open={deleteOpen}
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
