'use client';

import {
  useEffect,
  useId,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { WonDialog } from '@/components/pipeline/won-dialog';
import { VisitDetails } from '@/components/visits/visit-details';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { automationMessageStatusLabel } from '@/lib/visits/automation-status';
import { Avatar } from '@/components/ui/avatar';
import { DemoBadge } from '@/components/ui/demo-badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { ContactAssigneeControl } from '@/components/contacts/contact-controls';
import { completeTaskFromConversationAction } from '@/app/(app)/tarefas/actions';
import { AutomationsPauseControl } from '@/components/contacts/automations-pause-control';
import {
  addContactTagAction,
  removeContactTagAction,
  updateContactModelInterestAction,
  updateContactStageAction,
} from '@/app/(app)/contatos/actions';
import type {
  ConversationListRow,
  ConversationContactTag,
} from '@/lib/conversations/query';
import type {
  ConversationProductOption,
  ConversationProfileOption,
  ConversationStageOption,
  ConversationTagOption,
  ConversationWorkspaceData,
} from '@/lib/conversations/page-data';
import { isTerminalPipelineStage } from '@/lib/contacts/stages';
import type {
  PipelineCardData,
  PipelineLostReasonOption,
} from '@/lib/pipeline/page-data';
import { formatAgendaTime } from '@/lib/agenda/calendar';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import type { VisitContactOption } from '@/lib/visits/types';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type ContactPanelProps = {
  conversation: ConversationListRow | null;
  stages: ConversationStageOption[];
  profiles: ConversationProfileOption[];
  products: ConversationProductOption[];
  lostReasons: PipelineLostReasonOption[];
  tags: ConversationTagOption[];
  canReassign: boolean;
  canClaim: boolean;
  currentUserId: string;
  scheduledVisit: AgendaVisit | null;
  openTasks?: ContactOpenTask[] | null;
  visitDialogData: VisitDialogData;
  onContactUpdated: () => void;
};

type ContactOpenTask = ConversationWorkspaceData['selectedOpenTasks'][number];

function formatTaskDue(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function formatCreatedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function originLabel(sourceType: string | null) {
  if (
    sourceType === 'seeds' ||
    sourceType === 'nets' ||
    sourceType === 'spears'
  ) {
    return ptBR.settings.sources.groups[sourceType];
  }
  return ptBR.contacts.unknown;
}

function valueForAssignee(conversation: ConversationListRow) {
  const contact = conversation.contact;
  if (contact?.assignee_kind === 'ai') return 'IA';
  return contact?.assignee?.full_name ?? ptBR.contacts.unknown;
}

function conversationVisitLabel(value: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).formatToParts(new Date(value));
  const weekday = parts
    .find((part) => part.type === 'weekday')
    ?.value.replace(/\.$/, '');
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `Visita: ${weekday?.charAt(0).toLocaleUpperCase('pt-BR')}${weekday?.slice(1)} ${day}/${month}, ${formatAgendaTime(value)}`;
}

function InfoRow({
  label,
  children,
  control = false,
}: {
  label: string;
  children: ReactNode;
  control?: boolean;
}) {
  return (
    <div className="grid min-h-5 grid-cols-contact-summary items-center gap-2 text-size-label">
      <span className="text-texto2">{label}</span>
      <div
        className={`min-w-0 text-right font-medium text-marinho ${
          control ? '-my-1.5 -mr-2' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function PanelSection({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-fio py-4">
      {title ? (
        <h3 className="mb-2 text-size-caption font-semibold text-texto2">
          {title}
        </h3>
      ) : null}
      {children}
    </section>
  );
}

function ContactOpenTasks({
  conversationId,
  tasks,
  onCompleted,
}: {
  conversationId: string;
  tasks: ContactOpenTask[];
  onCompleted: () => void;
}) {
  const [completed, setCompleted] = useState<ContactOpenTask[]>([]);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const completedIds = new Set(completed.map(({ id }) => id));
  const open = tasks.filter(({ id }) => !completedIds.has(id));

  async function completeTask(task: ContactOpenTask) {
    if (pendingTaskId) return;
    setPendingTaskId(task.id);
    try {
      const result = await completeTaskFromConversationAction(
        task.id,
        conversationId,
      );
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      setCompleted((current) => [...current, task]);
      notify.success(ptBR.tasks.completed);
      onCompleted();
    } catch {
      notify.error(ptBR.tasks.completeError);
    } finally {
      setPendingTaskId(null);
    }
  }

  return (
    <PanelSection title={ptBR.conversations.contactPanel.tasks}>
      {open.length === 0 && completed.length === 0 ? (
        <p className="text-size-label text-texto2">
          {ptBR.conversations.contactPanel.noOpenTasks}
        </p>
      ) : (
        <ul className="-ml-2 space-y-0.5" data-slot="contact-open-tasks">
          {open.map((task) => {
            const due = formatTaskDue(task.dueAt);
            return (
              <li className="flex items-start gap-1" key={task.id}>
                <Checkbox
                  aria-label={`${ptBR.conversations.contactPanel.completeTask}: ${task.title}`}
                  checked={false}
                  className="-my-1.5"
                  disabled={pendingTaskId !== null}
                  onCheckedChange={() => void completeTask(task)}
                />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-size-label text-marinho">
                    {task.title}
                  </p>
                  {due ? (
                    <p
                      className={`text-size-caption ${
                        task.overdue ? 'font-medium text-alerta' : 'text-texto2'
                      }`}
                    >
                      {task.overdue
                        ? `${ptBR.conversations.contactPanel.overdueTask} · ${due}`
                        : due}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
          {completed.map((task) => (
            <li className="flex items-start gap-1" key={task.id}>
              <span
                aria-hidden="true"
                className="-my-1.5 flex size-8 shrink-0 items-center justify-center"
              >
                <span className="flex size-4 items-center justify-center rounded-sm bg-marinho text-branco">
                  <Check size={12} strokeWidth={3} />
                </span>
              </span>
              <p className="min-w-0 flex-1 break-words text-size-label text-texto2 line-through">
                <span className="sr-only">{ptBR.tasks.completed} </span>
                {task.title}
              </p>
            </li>
          ))}
        </ul>
      )}
    </PanelSection>
  );
}

function NextVisitCard({
  visit,
  onOpen,
}: {
  visit: AgendaVisit;
  onOpen: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const confirmation = visit.scheduledMessages.find(
    ({ code }) => code === 'M5',
  );
  const confirmationLabel = confirmation
    ? automationMessageStatusLabel(
        confirmation.status,
        confirmation.skip_reason,
        confirmation.scheduled_for,
        confirmation.updated_at,
      )
    : ptBR.conversations.contactPanel.confirmationNotScheduled;

  return (
    <button
      aria-describedby={descriptionId}
      aria-labelledby={titleId}
      className="flex w-full items-start gap-2.5 rounded-control bg-faixa px-3 py-2.5 text-left transition-colors hover:bg-faixa/70 focus-visible:outline-none focus-visible:shadow-focus"
      onClick={onOpen}
      type="button"
    >
      <CalendarDays
        aria-hidden="true"
        className="shrink-0 text-marinho"
        size={18}
      />
      <span className="min-w-0">
        <span
          className="block text-size-label font-semibold text-marinho"
          id={titleId}
        >
          {conversationVisitLabel(visit.starts_at)}
        </span>
        <span
          className="mt-0.5 block text-size-caption text-texto2"
          id={descriptionId}
        >
          {ptBR.conversations.contactPanel.confirmation}: {confirmationLabel}
        </span>
      </span>
    </button>
  );
}

function StageControl({
  contactId,
  stageId,
  stages,
  onUpdated,
}: {
  contactId: string;
  stageId: string | null;
  stages: ConversationStageOption[];
  onUpdated: () => void;
}) {
  const [value, setValue] = useState(stageId ?? 'none');
  const [pending, startTransition] = useTransition();
  const currentStage = stages.find((stage) => stage.id === stageId);
  const currentTerminalStage =
    currentStage && isTerminalPipelineStage(currentStage.system_kind)
      ? currentStage
      : null;
  const selectedStage = stages.find((stage) => stage.id === value);
  const selectableStages = stages.filter(
    (stage) => !isTerminalPipelineStage(stage.system_kind),
  );

  useEffect(() => setValue(stageId ?? 'none'), [stageId]);

  function updateStage(nextValue: string) {
    const previous = value;
    setValue(nextValue);
    const formData = new FormData();
    formData.set('stage_id', nextValue === 'none' ? '' : nextValue);
    startTransition(async () => {
      try {
        const state = await updateContactStageAction(contactId, null, formData);
        if (state?.ok) {
          notify.success(ptBR.contacts.fields.stageSaved);
          onUpdated();
          return;
        }
        setValue(previous);
        notify.error(state?.error ?? ptBR.contacts.errors.stage);
      } catch {
        setValue(previous);
        notify.error(ptBR.contacts.errors.stage);
      }
    });
  }

  return (
    <div>
      <Select disabled={pending} onValueChange={updateStage} value={value}>
        <SelectTrigger
          aria-label={ptBR.conversations.contactPanel.stage}
          className="ml-auto h-8 w-full justify-end border-transparent bg-transparent px-2 py-1 text-size-label hover:border-fio hover:bg-branco focus-visible:border-fio focus-visible:ring-0"
        >
          <SelectValue>
            {selectedStage && isTerminalPipelineStage(selectedStage.system_kind)
              ? selectedStage.name
              : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">
            {ptBR.contacts.fields.outsidePipeline}
          </SelectItem>
          {currentTerminalStage ? (
            <SelectItem value={currentTerminalStage.id}>
              {currentTerminalStage.name}
            </SelectItem>
          ) : null}
          {selectableStages.map((stage) => (
            <SelectItem key={stage.id} value={stage.id}>
              {stage.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ModelControl({
  contactId,
  modelId,
  products,
  onUpdated,
}: {
  contactId: string;
  modelId: string | null;
  products: ConversationProductOption[];
  onUpdated: () => void;
}) {
  const [value, setValue] = useState(modelId ?? 'none');
  const [pending, startTransition] = useTransition();

  useEffect(() => setValue(modelId ?? 'none'), [modelId]);

  function updateModel(nextValue: string) {
    const previous = value;
    setValue(nextValue);
    const formData = new FormData();
    formData.set('model_interest_id', nextValue === 'none' ? '' : nextValue);
    startTransition(async () => {
      try {
        const state = await updateContactModelInterestAction(
          contactId,
          null,
          formData,
        );
        if (state?.ok) {
          notify.success(ptBR.contacts.fields.saved);
          onUpdated();
          return;
        }
        setValue(previous);
        notify.error(state?.error ?? ptBR.contacts.errors.save);
      } catch {
        setValue(previous);
        notify.error(ptBR.contacts.errors.save);
      }
    });
  }

  return (
    <div>
      <Select disabled={pending} onValueChange={updateModel} value={value}>
        <SelectTrigger
          aria-label={ptBR.conversations.contactPanel.model}
          className="ml-auto h-8 w-full justify-end border-transparent bg-transparent px-2 py-1 text-size-label hover:border-fio hover:bg-branco focus-visible:border-fio focus-visible:ring-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">
            {ptBR.conversations.contactPanel.noModel}
          </SelectItem>
          {products.map((product) => (
            <SelectItem key={product.id} value={product.id}>
              {[product.brand, product.model, product.version]
                .filter(Boolean)
                .join(' ')}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ContactTags({
  contactId,
  currentTags,
  tags,
  onUpdated,
}: {
  contactId: string;
  currentTags: ConversationContactTag[];
  tags: ConversationTagOption[];
  onUpdated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const currentIds = new Set(currentTags.map(({ id }) => id));
  const availableTags = tags.filter(({ id }) => !currentIds.has(id));

  function changeTag(tagId: string, add: boolean) {
    const formData = new FormData();
    formData.set('tag_id', tagId);
    startTransition(async () => {
      try {
        const state = add
          ? await addContactTagAction(contactId, null, formData)
          : await removeContactTagAction(contactId, null, formData);
        if (state?.ok) {
          notify.success(ptBR.contacts.fields.saved);
          setOpen(false);
          onUpdated();
          return;
        }
        notify.error(state?.error ?? ptBR.contacts.errors.tag);
      } catch {
        notify.error(ptBR.contacts.errors.tag);
      }
    });
  }

  return (
    <PanelSection title={ptBR.contacts.fields.tags}>
      <div className="flex flex-wrap items-center gap-1.5">
        {currentTags.map((tag) => (
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-size-caption"
            key={tag.id}
            style={{ borderColor: tag.color, color: tag.color }}
          >
            {tag.name}
            <button
              aria-label={`${ptBR.contacts.fields.removeTag}: ${tag.name}`}
              className="inline-flex size-8 items-center justify-center rounded-full hover:bg-faixa disabled:opacity-50"
              disabled={pending}
              onClick={() => changeTag(tag.id, false)}
              type="button"
            >
              <X aria-hidden="true" size={12} />
            </button>
          </span>
        ))}
        {availableTags.length > 0 ? (
          <div className="relative">
            <button
              aria-expanded={open}
              aria-haspopup="dialog"
              className="rounded-control px-2 py-1 text-size-caption font-medium text-marinho hover:bg-faixa disabled:opacity-50"
              disabled={pending}
              onClick={() => setOpen((isOpen) => !isOpen)}
              type="button"
            >
              + {ptBR.conversations.contactPanel.addTag}
            </button>
            {open ? (
              <div
                aria-label={ptBR.contacts.fields.addTag}
                className="absolute right-0 top-full z-20 mt-1 min-w-40 rounded-control border border-fio bg-branco p-1 shadow-floating"
                role="dialog"
              >
                {availableTags.map((tag) => (
                  <button
                    className="block w-full rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                    key={tag.id}
                    onClick={() => changeTag(tag.id, true)}
                    type="button"
                  >
                    {tag.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </PanelSection>
  );
}

export function ContactPanel({
  conversation,
  stages,
  profiles,
  products,
  lostReasons,
  tags,
  canReassign,
  canClaim,
  currentUserId,
  scheduledVisit,
  openTasks = null,
  visitDialogData,
  onContactUpdated,
}: ContactPanelProps) {
  const router = useRouter();
  const [lostOpen, setLostOpen] = useState(false);
  const [wonOpen, setWonOpen] = useState(false);
  const [visitDialogOpen, setVisitDialogOpen] = useState(false);
  const [rescheduleVisit, setRescheduleVisit] = useState<AgendaVisit | null>(
    null,
  );
  const [selectedVisit, setSelectedVisit] = useState<AgendaVisit | null>(
    scheduledVisit,
  );
  const [visitDetailsOpen, setVisitDetailsOpen] = useState(false);
  useEffect(() => {
    setLostOpen(false);
    setWonOpen(false);
    setVisitDialogOpen(false);
    setRescheduleVisit(null);
    setVisitDetailsOpen(false);
  }, [conversation?.contact?.id]);
  useEffect(() => {
    if (scheduledVisit) {
      setSelectedVisit(scheduledVisit);
    } else if (!visitDetailsOpen) {
      setSelectedVisit(null);
    }
  }, [scheduledVisit, visitDetailsOpen]);

  if (!conversation?.contact) {
    return <aside aria-label="Dados do contato" className="h-full bg-branco" />;
  }

  const contact = conversation.contact;
  const name =
    contact.name ??
    (contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato');
  const funnel =
    contact.stage?.phase === 'presales'
      ? ptBR.conversations.contactPanel.presales
      : contact.stage?.phase === 'sales'
        ? ptBR.conversations.contactPanel.sales
        : ptBR.contacts.unknown;
  const sinceDate = formatCreatedDate(contact.created_at);
  const assigneeLabel = valueForAssignee(conversation);
  const isWon = contact.stage?.system_kind === 'won';
  const isLost = contact.stage?.system_kind === 'lost';
  const pipelineContact: PipelineCardData = {
    id: contact.id,
    isDemo: contact.is_demo,
    name,
    phone: contact.phone_e164,
    stageId: contact.stage_id ?? '',
    stageEnteredAt: contact.stage_entered_at,
    assigneeKind: contact.assignee_kind,
    assigneeName: contact.assignee?.full_name ?? null,
    sourceLabel: originLabel(contact.source_type),
    modelId: contact.model_interest_id,
    model: contact.model?.model ?? null,
    conversation: null,
  };
  const visitContact: VisitContactOption = {
    id: contact.id,
    name: contact.name,
    phone: contact.phone_e164,
    modelInterestId: contact.model_interest_id,
    assigneeUserId: contact.assignee_user_id,
    assigneeName: contact.assignee?.full_name ?? null,
  };

  function refreshContact() {
    onContactUpdated();
    router.refresh();
  }

  return (
    <aside
      aria-label="Dados do contato"
      className="flex h-full min-h-0 flex-col border-l border-fio bg-branco"
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-5" data-layout-scroll>
        <div className="flex items-center gap-3 pb-4 pt-5">
          <Avatar className="text-size-label" name={name} size={52} />
          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 break-words text-size-emphasis font-bold text-marinho">
              {name}
              {contact.is_demo ? <DemoBadge /> : null}
            </h2>
            <p className="mt-0.5 text-size-caption text-texto2">
              {[
                contact.city,
                sinceDate
                  ? `${ptBR.conversations.contactPanel.since} ${sinceDate}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <PanelSection title={ptBR.conversations.contactPanel.business}>
          <div className="space-y-2">
            <InfoRow label={ptBR.conversations.contactPanel.funnel}>
              {funnel}
            </InfoRow>
            <InfoRow control label={ptBR.conversations.contactPanel.stage}>
              <StageControl
                contactId={contact.id}
                onUpdated={onContactUpdated}
                stageId={contact.stage_id}
                stages={stages}
              />
            </InfoRow>
            <InfoRow control label={ptBR.conversations.contactPanel.assignee}>
              <ContactAssigneeControl
                assigneeLabel={assigneeLabel}
                assigneeUserId={contact.assignee_user_id}
                canClaim={canClaim && contact.assignee_kind === 'none'}
                canReassign={canReassign}
                compact
                contactId={contact.id}
                onUpdated={onContactUpdated}
                profiles={profiles}
              />
            </InfoRow>
            <InfoRow label={ptBR.conversations.contactPanel.source}>
              {originLabel(contact.source_type)}
            </InfoRow>
          </div>
        </PanelSection>

        <PanelSection title={ptBR.conversations.contactPanel.interest}>
          <div className="space-y-2">
            <InfoRow control label={ptBR.conversations.contactPanel.model}>
              <ModelControl
                contactId={contact.id}
                modelId={contact.model_interest_id}
                onUpdated={onContactUpdated}
                products={products}
              />
            </InfoRow>
          </div>
        </PanelSection>

        {selectedVisit ||
        (!isWon &&
          (contact.assignee_kind === 'user' || canClaim || canReassign)) ? (
          <PanelSection title={ptBR.conversations.contactPanel.nextAction}>
            {selectedVisit ? (
              <NextVisitCard
                onOpen={() => setVisitDetailsOpen(true)}
                visit={selectedVisit}
              />
            ) : (
              <Button
                className="w-full"
                iconLeft={CalendarPlus}
                onClick={() => {
                  setRescheduleVisit(null);
                  setVisitDialogOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                {ptBR.conversations.contactPanel.scheduleVisit}
              </Button>
            )}
          </PanelSection>
        ) : null}

        {openTasks ? (
          <ContactOpenTasks
            conversationId={conversation.id}
            key={contact.id}
            onCompleted={() => router.refresh()}
            tasks={openTasks}
          />
        ) : null}

        <PanelSection>
          <AutomationsPauseControl
            contactId={contact.id}
            onUpdated={onContactUpdated}
            paused={contact.automations_paused}
          />
        </PanelSection>

        <ContactTags
          contactId={contact.id}
          currentTags={contact.tags ?? []}
          onUpdated={onContactUpdated}
          tags={tags}
        />
      </div>

      <div className="shrink-0 space-y-2 p-5">
        {!isWon && !isLost ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              iconLeft={XCircle}
              onClick={() => setLostOpen(true)}
              type="button"
              variant="secondary"
            >
              Perdido
            </Button>
            <Button
              iconLeft={Trophy}
              onClick={() => setWonOpen(true)}
              type="button"
              variant="primary"
            >
              Ganho
            </Button>
          </div>
        ) : isLost ? (
          <Button
            className="w-full"
            iconLeft={Trophy}
            onClick={() => setWonOpen(true)}
            type="button"
            variant="primary"
          >
            Ganho
          </Button>
        ) : null}
        <Button asChild className="w-full" variant="secondary">
          <Link href={`/contatos/${contact.id}`}>
            {ptBR.conversations.contactPanel.openContact}
          </Link>
        </Button>
      </div>
      {lostOpen ? (
        <LostDialog
          contact={pipelineContact}
          onOpenChange={setLostOpen}
          onSuccess={() => {
            setLostOpen(false);
            refreshContact();
          }}
          open
          products={products}
          reasons={lostReasons}
        />
      ) : null}
      {wonOpen ? (
        <WonDialog
          contact={pipelineContact}
          onOpenChange={setWonOpen}
          onSuccess={() => {
            setWonOpen(false);
            refreshContact();
          }}
          open
          products={products}
        />
      ) : null}
      {visitDialogOpen ? (
        <VisitDialog
          canReassign={visitDialogData.canReassign}
          canScheduleUnassigned={visitDialogData.canScheduleUnassigned}
          contact={visitContact}
          currentUserId={currentUserId}
          holidays={visitDialogData.holidays}
          hours={visitDialogData.hours}
          m5At={visitDialogData.m5At}
          m5Enabled={visitDialogData.m5Enabled}
          mode={rescheduleVisit ? 'reschedule' : 'create'}
          onOpenChange={(open) => {
            setVisitDialogOpen(open);
            if (!open) setRescheduleVisit(null);
          }}
          onSuccess={() => {
            setVisitDialogOpen(false);
            setRescheduleVisit(null);
            refreshContact();
          }}
          open
          profiles={visitDialogData.profiles}
          products={visitDialogData.products}
          visit={rescheduleVisit ?? undefined}
        />
      ) : null}
      {selectedVisit ? (
        <VisitDetails
          onOpenChange={(open) => {
            setVisitDetailsOpen(open);
            if (!open) setSelectedVisit(null);
          }}
          onReschedule={() => {
            setRescheduleVisit({
              ...selectedVisit,
              contact: {
                ...(selectedVisit.contact ?? {
                  id: contact.id,
                  name: contact.name,
                  phone: contact.phone_e164,
                  modelInterestId: contact.model_interest_id,
                  conversationId: conversation.id,
                }),
                assigneeUserId: contact.assignee_user_id,
                assigneeName: contact.assignee?.full_name ?? null,
              },
            });
            setVisitDetailsOpen(false);
            setVisitDialogOpen(true);
          }}
          onUpdated={refreshContact}
          open={visitDetailsOpen}
          visit={selectedVisit}
        />
      ) : null}
    </aside>
  );
}
