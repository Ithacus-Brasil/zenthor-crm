'use client';

import {
  CalendarDays,
  Check,
  ChevronDown,
  MessageCircle,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { updateTaskStatusAction } from '@/app/(app)/tarefas/actions';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { VisitDetails } from '@/components/visits/visit-details';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { InfoStrip } from '@/components/ui/modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Tag } from '@/components/ui/tag';
import type { PipelineCardData } from '@/lib/pipeline/page-data';
import {
  resolveTaskMessage,
  taskCounters,
  taskDueLabel,
  taskOriginLabel,
  taskSection,
  taskTypeLabel,
} from '@/lib/tasks/tasks';
import type { TaskPageData, TaskPageTask } from '@/lib/tasks/page-data';
import { createClient } from '@/lib/supabase/client';
import { TaskDialog } from './task-dialog';

type VisitDialogState = {
  mode: 'reschedule';
  visit: TaskPageData['visits'][number];
} | null;

type SectionKey = 'overdue' | 'today' | 'upcoming';

const sectionLabels: Record<SectionKey, string> = {
  overdue: 'Atrasadas',
  today: 'Hoje',
  upcoming: 'Próximos 7 dias',
};
const counterLabels: Record<SectionKey, string> = {
  overdue: 'atrasadas',
  today: 'para hoje',
  upcoming: 'nos próximos 7 dias',
};

function dateHeading(now: Date) {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
  }).format(now);
  return formatted.charAt(0).toLocaleUpperCase('pt-BR') + formatted.slice(1);
}

function taskTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(value));
}

function taskDateTime(value: string) {
  const date = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(value));
  return `${date} ${taskTime(value)}`;
}

function contactLabel(task: TaskPageTask) {
  if (!task.contact) return task.contact_id ? 'Contato restrito' : null;
  return task.contact.name || task.contact.phone || 'Contato';
}

function dueToneClass(tone: string) {
  if (tone === 'alerta') return 'text-alerta';
  if (tone === 'atencao') return 'text-atencao';
  return 'text-texto2';
}

function messageSource(task: TaskPageTask) {
  const templateName =
    task.origin === 'cadence'
      ? 'Follow-up de negociação'
      : task.origin === 'post_visit'
        ? 'Pós-visita'
        : task.origin === 'no_show'
          ? 'Não compareceu'
          : null;
  return templateName
    ? `Modelo de texto "${templateName}". Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.`
    : 'Modelo de texto. Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.';
}

function lostContact(task: TaskPageTask): PipelineCardData | null {
  if (!task.contact) return null;
  const contact = task.contact;
  return {
    id: contact.id,
    name: contact.name ?? contact.phone ?? 'Contato',
    phone: contact.phone,
    stageId: contact.stageId ?? '',
    stageEnteredAt: contact.stageEnteredAt,
    assigneeUserId: contact.assigneeId,
    assigneeKind: contact.assigneeKind,
    assigneeName: contact.assigneeName,
    sourceLabel: null,
    modelId: contact.modelId,
    model: contact.modelName,
    conversation: contact.conversationId
      ? {
          id: contact.conversationId,
          unreadCount: 0,
          lastMessageAt: null,
          lastMessageDirection: null,
          aiPaused: false,
        }
      : null,
  };
}

function TaskRow({
  allScope,
  now,
  onComplete,
  onOpen,
  pendingTaskId,
  selected,
  task,
}: {
  allScope: boolean;
  now: Date;
  onComplete: (task: TaskPageTask) => void;
  onOpen: (task: TaskPageTask) => void;
  pendingTaskId: string | null;
  selected: boolean;
  task: TaskPageTask;
}) {
  const due = taskDueLabel(task.due_at, now);
  const optedOut = Boolean(task.contact?.optOut);
  const actionLabel = optedOut
    ? 'Concluir'
    : task.suggested_message
      ? 'Enviar mensagem'
      : task.contact
        ? 'Abrir ficha'
        : 'Concluir';

  return (
    <div
      aria-label={`Tarefa: ${task.title}`}
      aria-pressed={selected}
      className={`flex items-center gap-3 border-b border-fio px-4 py-3 transition-colors last:border-b-0 ${
        selected ? 'bg-faixa/70' : 'bg-branco hover:bg-fundo'
      }`}
      onClick={() => onOpen(task)}
      onKeyDown={(event) => {
        if (
          event.target === event.currentTarget &&
          (event.key === 'Enter' || event.key === ' ')
        ) {
          event.preventDefault();
          onOpen(task);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <Checkbox
        aria-label={`Concluir tarefa: ${task.title}`}
        checked={task.status === 'done'}
        disabled={pendingTaskId === task.id}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={() => onComplete(task)}
      />
      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-[14px] font-medium ${
            task.status === 'done' ? 'text-texto2 line-through' : 'text-marinho'
          }`}
          data-slot="task-row-title"
        >
          {task.title}
        </p>
        <div
          className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-texto2"
          data-slot="task-row-meta"
        >
          <Tag>{taskOriginLabel(task.origin, task.type)}</Tag>
          {task.priority === 'high' ? (
            <Tag className="shrink-0 border-atencao bg-atencao/10 text-atencao">
              Alta
            </Tag>
          ) : null}
          <span className="min-w-0 truncate">
            {contactLabel(task) ?? 'Sem contato'}
            {task.contact?.modelName ? ` · ${task.contact.modelName}` : ''}
            {task.contact?.stageName
              ? ` · ${task.contact.stageName.toLocaleLowerCase('pt-BR')}`
              : ''}
            {allScope && task.assigneeName ? ` · ${task.assigneeName}` : ''}
          </span>
        </div>
      </div>
      <p
        className={`shrink-0 text-[12px] font-medium ${dueToneClass(due.tone)}`}
      >
        {due.label}
      </p>
      {task.suggested_message && !optedOut ? (
        <Button
          aria-label={actionLabel}
          disabled={!task.conversationId || pendingTaskId === task.id}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(task);
          }}
          title={
            task.conversationId ? undefined : 'Contato sem conversa no WhatsApp'
          }
          type="button"
          variant="secondary"
        >
          {actionLabel}
        </Button>
      ) : task.contact && !optedOut ? (
        <Button
          asChild
          onClick={(event) => event.stopPropagation()}
          disabled={pendingTaskId === task.id}
          variant="secondary"
        >
          <Link href={`/contatos/${task.contact.id}`}>{actionLabel}</Link>
        </Button>
      ) : (
        <Button
          disabled={pendingTaskId === task.id}
          onClick={(event) => {
            event.stopPropagation();
            onComplete(task);
          }}
          type="button"
          variant="secondary"
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

function VisitRow({
  onOpen,
  visit,
}: {
  onOpen: (visit: TaskPageData['visits'][number]) => void;
  visit: TaskPageData['visits'][number];
}) {
  const contactName = visit.contact?.name || visit.contact?.phone || 'Contato';
  return (
    <div
      className="flex items-center gap-3 border-b border-fio bg-branco px-4 py-3 last:border-b-0"
      data-slot="today-visit"
    >
      <CalendarDays
        aria-hidden="true"
        className="shrink-0 text-marinho"
        size={18}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Tag>Visita agendada</Tag>
          <p className="truncate text-[14px] font-semibold text-marinho">
            Visita: {contactName}
          </p>
        </div>
        <p className="mt-1 truncate text-[12px] text-texto2">
          {visit.productModel ?? 'Sem modelo'} · com {visit.sellerName ?? '—'}
        </p>
      </div>
      <p className="shrink-0 text-[12px] font-medium text-texto2">
        {taskTime(visit.starts_at)}
      </p>
      <Button
        onClick={() => onOpen(visit)}
        size="sm"
        type="button"
        variant="secondary"
      >
        Registrar visita
      </Button>
    </div>
  );
}

function TaskDetailsPanel({
  autoLostDays,
  onComplete,
  onClose,
  onEdit,
  onOpenLost,
  onOpenMessage,
  onReopen,
  pendingTaskId,
  storeName,
  task,
}: {
  autoLostDays: number;
  onComplete: (task: TaskPageTask) => void;
  onClose: () => void;
  onEdit: (task: TaskPageTask) => void;
  onOpenLost: () => void;
  onOpenMessage: (task: TaskPageTask) => void;
  onReopen: (task: TaskPageTask) => void;
  pendingTaskId: string | null;
  storeName: string | null;
  task: TaskPageTask;
}) {
  const due = taskDueLabel(task.due_at);
  const optedOut = Boolean(task.contact?.optOut);
  const message = task.suggested_message
    ? resolveTaskMessage(task.suggested_message, {
        contactName: task.contact?.name,
        model: task.contact?.modelName,
        storeName,
        nextVisitAt: task.contact?.nextVisitAt,
      })
    : null;
  const suggestedMessage = Boolean(message);

  return (
    <aside
      aria-label="Detalhes da tarefa"
      className="fixed inset-y-0 right-0 z-30 flex h-screen w-[360px] max-w-[calc(100vw-88px)] flex-col gap-4 overflow-y-auto border-l border-fio bg-branco p-5"
      data-slot="task-details"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {suggestedMessage ? (
            <>
              <h2 className="text-[16px] font-semibold text-marinho">
                Mensagem sugerida
              </h2>
              <p className="mt-1 break-words text-[12px] text-texto2">
                {task.title} · {contactLabel(task) ?? 'Contato'}
              </p>
            </>
          ) : (
            <>
              <Tag>{taskOriginLabel(task.origin, task.type)}</Tag>
              <h2 className="mt-2 break-words text-[16px] font-semibold text-marinho">
                {task.title}
              </h2>
            </>
          )}
        </div>
        <Button
          aria-label="Fechar detalhes da tarefa"
          className="size-8 shrink-0"
          onClick={onClose}
          size="icon"
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" size={16} />
        </Button>
      </div>

      {optedOut ? (
        <>
          <InfoStrip>
            Este contato não aceita mensagens pelo WhatsApp.
          </InfoStrip>
          {task.status === 'open' ? (
            <Button
              className="w-full"
              onClick={() => onComplete(task)}
              type="button"
            >
              Concluir tarefa
            </Button>
          ) : task.status === 'done' ? (
            <Button
              className="w-full"
              disabled={pendingTaskId === task.id}
              onClick={() => onReopen(task)}
              type="button"
              variant="secondary"
            >
              Reabrir
            </Button>
          ) : null}
        </>
      ) : (
        <>
          {message ? (
            <section className="space-y-3">
              <div className="whitespace-pre-wrap rounded-control bg-fundo p-3 text-[13px] text-marinho">
                {message.text}
              </div>
              <p className="text-[12px] leading-5 text-texto2">
                {messageSource(task)}
              </p>
              {task.status === 'open' ? (
                <Button
                  className="w-full"
                  disabled={!task.conversationId}
                  onClick={() => onOpenMessage(task)}
                  title={
                    task.conversationId
                      ? undefined
                      : 'Contato sem conversa no WhatsApp'
                  }
                  type="button"
                >
                  <MessageCircle aria-hidden="true" size={16} />
                  Abrir conversa com a mensagem pronta
                </Button>
              ) : task.status === 'done' ? (
                <Button
                  className="w-full"
                  disabled={pendingTaskId === task.id}
                  onClick={() => onReopen(task)}
                  type="button"
                  variant="secondary"
                >
                  Reabrir
                </Button>
              ) : null}
              {task.isFinalCadenceStep ? (
                <Button
                  className="w-full"
                  onClick={onOpenLost}
                  type="button"
                  variant="secondary"
                >
                  Marcar como perdido (parou de responder)
                </Button>
              ) : null}
              {task.isFinalCadenceStep ? (
                <p className="text-[12px] leading-5 text-texto2">
                  Sem resposta {autoLostDays} dias depois deste último
                  follow-up, o negócio vai sozinho para Perdido, com motivo
                  &quot;Parou de responder&quot;.
                </p>
              ) : null}
            </section>
          ) : (
            <dl className="space-y-3 border-y border-fio py-3 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-texto2">Tipo</dt>
                <dd className="text-right font-medium text-marinho">
                  {taskTypeLabel(task.type)}
                </dd>
              </div>
              {task.contact_id ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-texto2">Contato</dt>
                  <dd className="text-right font-medium text-marinho">
                    {task.contact ? (
                      <Link
                        className="underline underline-offset-2"
                        href={`/contatos/${task.contact_id}`}
                      >
                        {contactLabel(task) ?? 'Contato restrito'}
                      </Link>
                    ) : (
                      <span>Contato restrito</span>
                    )}
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-texto2">Responsável</dt>
                <dd className="text-right font-medium text-marinho">
                  {task.assigneeName ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-texto2">Vencimento</dt>
                <dd
                  className={`text-right font-medium ${dueToneClass(due.tone)}`}
                >
                  {taskDateTime(task.due_at)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-texto2">Prioridade</dt>
                <dd className="text-right font-medium text-marinho">
                  {task.priority === 'high'
                    ? 'Alta'
                    : task.priority === 'low'
                      ? 'Baixa'
                      : 'Normal'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-texto2">Status</dt>
                <dd className="text-right font-medium text-marinho">
                  {task.status === 'open' ? 'Aberta' : 'Concluída'}
                </dd>
              </div>
            </dl>
          )}

          {!message && task.isFinalCadenceStep ? (
            <div className="space-y-3">
              <Button
                className="w-full"
                onClick={onOpenLost}
                type="button"
                variant="secondary"
              >
                Marcar como perdido (parou de responder)
              </Button>
              <p className="text-[12px] leading-5 text-texto2">
                Sem resposta {autoLostDays} dias depois deste último follow-up,
                o negócio vai sozinho para Perdido, com motivo &quot;Parou de
                responder&quot;.
              </p>
            </div>
          ) : null}

          {suggestedMessage ? (
            <Button
              className="w-full"
              disabled={pendingTaskId === task.id}
              onClick={() => onEdit(task)}
              type="button"
              variant="secondary"
            >
              Editar tarefa
            </Button>
          ) : null}

          {!suggestedMessage ? (
            <div className="mt-auto space-y-2 border-t border-fio pt-3">
              <Button
                className="w-full"
                disabled={pendingTaskId === task.id}
                onClick={() => onEdit(task)}
                type="button"
                variant="secondary"
              >
                <Pencil aria-hidden="true" size={14} />
                Editar
              </Button>
              {task.status === 'open' ? (
                <Button
                  className="w-full"
                  disabled={pendingTaskId === task.id}
                  onClick={() => onComplete(task)}
                  type="button"
                >
                  <Check aria-hidden="true" size={14} />
                  Concluir
                </Button>
              ) : task.status === 'done' ? (
                <Button
                  className="w-full"
                  disabled={pendingTaskId === task.id}
                  onClick={() => onReopen(task)}
                  type="button"
                  variant="secondary"
                >
                  Reabrir
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </aside>
  );
}

export function TasksClient({ data }: { data: TaskPageData }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<TaskPageTask | null>(null);
  const [fixedContact, setFixedContact] = useState<
    | {
        id: string;
        name: string | null;
        phone: string | null;
        modelInterestId: string | null;
        assigneeUserId: string | null;
        assigneeName: string | null;
      }
    | undefined
  >(undefined);
  const [visitDialog, setVisitDialog] = useState<VisitDialogState>(null);
  const [selectedVisit, setSelectedVisit] = useState<
    TaskPageData['visits'][number] | null
  >(null);
  const [lostTask, setLostTask] = useState<TaskPageTask | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [undoTask, setUndoTask] = useState<TaskPageTask | null>(null);
  const now = useMemo(() => new Date(), []);
  const undoTimer = useRef<number | null>(null);
  const refreshTimer = useRef<number | null>(null);
  const modalOpenRef = useRef(false);
  const refreshQueued = useRef(false);

  const modalOpen =
    taskDialogOpen ||
    Boolean(selectedVisit) ||
    Boolean(visitDialog) ||
    Boolean(lostTask);
  const selectedTask = data.selectedTask;
  const selectedTaskId = searchParams.get('tarefa');
  const counters = taskCounters(data.tasks, now);
  const rowsBySection = useMemo(
    () => ({
      overdue: data.tasks.filter(
        (task) => taskSection(task.due_at, now) === 'overdue',
      ),
      today: data.tasks.filter(
        (task) => taskSection(task.due_at, now) === 'today',
      ),
      upcoming: data.tasks.filter(
        (task) => taskSection(task.due_at, now) === 'upcoming',
      ),
    }),
    [data.tasks, now],
  );
  const showEmpty =
    rowsBySection.overdue.length === 0 &&
    rowsBySection.today.length === 0 &&
    rowsBySection.upcoming.length === 0 &&
    data.visits.length === 0;

  const updateQuery = useCallback(
    (values: { escopo?: string | null; tarefa?: string | null }) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(values)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      const query = params.toString();
      router.push(query ? `/tarefas?${query}` : '/tarefas');
    },
    [router, searchParams],
  );

  const scheduleRefresh = useCallback(() => {
    if (modalOpenRef.current) {
      refreshQueued.current = true;
      return;
    }
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null;
      router.refresh();
    }, 500);
  }, [router]);

  useEffect(() => {
    modalOpenRef.current = modalOpen;
    if (!modalOpen && refreshQueued.current) {
      refreshQueued.current = false;
      scheduleRefresh();
    }
  }, [modalOpen, scheduleRefresh]);

  useEffect(() => {
    const channel = supabase
      .channel('tasks-page')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'visits' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [scheduleRefresh, supabase]);

  useEffect(
    () => () => {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
    },
    [],
  );

  async function setTaskStatus(task: TaskPageTask, status: 'open' | 'done') {
    setPendingTaskId(task.id);
    let result: Awaited<ReturnType<typeof updateTaskStatusAction>>;
    try {
      result = await updateTaskStatusAction(task.id, status);
    } catch {
      setTaskError('Não foi possível atualizar a tarefa. Tente novamente.');
      setPendingTaskId(null);
      return;
    }
    setPendingTaskId(null);
    if ('error' in result) {
      setTaskError(result.error);
      setUndoTask(null);
      return;
    }
    setTaskError(null);
    if (status === 'done') {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
      setUndoTask(task);
      undoTimer.current = window.setTimeout(() => {
        setUndoTask(null);
        undoTimer.current = null;
      }, 5000);
    } else {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
      setUndoTask(null);
    }
    router.refresh();
  }

  function openNewTask(contact?: typeof fixedContact) {
    setTaskToEdit(null);
    setFixedContact(contact);
    setTaskDialogOpen(true);
  }

  function openEditTask(task: TaskPageTask) {
    setTaskToEdit(task);
    setFixedContact(undefined);
    setTaskDialogOpen(true);
  }

  function openConversation(task: TaskPageTask) {
    if (!task.conversationId) return;
    router.push(
      `/conversas/${task.conversationId}?tarefa=${encodeURIComponent(task.id)}`,
    );
  }

  const headingDate = dateHeading(now);
  const lostContactData = lostTask ? lostContact(lostTask) : null;

  return (
    <section
      className={`mx-auto flex h-full min-h-0 max-w-[1440px] flex-col gap-4 px-6 py-5 ${
        selectedTask ? 'lg:pr-[336px]' : ''
      }`}
      data-slot="tasks-page"
    >
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-marinho">Meu dia</h1>
          <p className="mt-1 text-[13px] text-texto2">
            {headingDate} ·{' '}
            {data.scope === 'todas'
              ? 'Todos os vendedores'
              : data.currentUserName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {data.canViewAll ? (
            <SegmentedControl
              ariaLabel="Escopo das tarefas"
              onValueChange={(scope) => updateQuery({ escopo: scope })}
              options={[
                { value: 'minhas', label: 'Minhas' },
                { value: 'todas', label: 'Todas' },
              ]}
              value={data.scope}
            />
          ) : null}
          <Button onClick={() => openNewTask()} type="button">
            <Plus aria-hidden="true" size={16} />
            Nova tarefa
          </Button>
        </div>
      </header>

      <div
        aria-label="Resumo das tarefas"
        className="flex flex-wrap gap-2"
        data-slot="task-counters"
      >
        {(['overdue', 'today', 'upcoming'] as const).map((section) => (
          <div
            className="inline-flex items-center gap-1.5 rounded-full border border-fio bg-branco px-3 py-1"
            key={section}
          >
            <span
              className={`text-[16px] font-semibold ${
                section === 'overdue' ? 'text-alerta' : 'text-marinho'
              }`}
            >
              {counters[section]}
            </span>
            <span className="text-[11px] text-texto2">
              {counterLabels[section]}
            </span>
          </div>
        ))}
      </div>

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto">
        {showEmpty ? (
          <div className="flex min-h-[240px] items-center justify-center rounded-card border border-dashed border-fio bg-branco px-6 text-center">
            <p className="text-[15px] font-medium text-texto2">
              Nada para hoje. Bom trabalho!
            </p>
          </div>
        ) : null}

        {rowsBySection.overdue.length > 0 ? (
          <TaskSection
            allScope={data.scope === 'todas'}
            now={now}
            onComplete={(task) => void setTaskStatus(task, 'done')}
            onOpen={(task) => updateQuery({ tarefa: task.id })}
            pendingTaskId={pendingTaskId}
            selectedTaskId={selectedTaskId}
            section="overdue"
            tasks={rowsBySection.overdue}
          />
        ) : null}

        {rowsBySection.today.length > 0 || data.visits.length > 0 ? (
          <section className="overflow-hidden rounded-card border border-fio bg-branco">
            <header className="flex items-center justify-between border-b border-fio px-4 py-3">
              <h2 className="text-[14px] font-semibold text-marinho">
                Hoje
                <span className="ml-1.5 text-[12px] font-normal text-texto2">
                  {rowsBySection.today.length + data.visits.length}
                </span>
              </h2>
            </header>
            {[
              ...rowsBySection.today.map((task) => ({
                kind: 'task' as const,
                at: task.due_at,
                task,
              })),
              ...data.visits.map((visit) => ({
                kind: 'visit' as const,
                at: visit.starts_at,
                visit,
              })),
            ]
              .sort((first, second) => first.at.localeCompare(second.at))
              .map((row) =>
                row.kind === 'task' ? (
                  <TaskRow
                    allScope={data.scope === 'todas'}
                    key={row.task.id}
                    now={now}
                    onComplete={(task) => void setTaskStatus(task, 'done')}
                    onOpen={(task) => updateQuery({ tarefa: task.id })}
                    pendingTaskId={pendingTaskId}
                    selected={selectedTaskId === row.task.id}
                    task={row.task}
                  />
                ) : (
                  <VisitRow
                    key={row.visit.id}
                    onOpen={setSelectedVisit}
                    visit={row.visit}
                  />
                ),
              )}
          </section>
        ) : null}

        {rowsBySection.upcoming.length > 0 ? (
          <details className="overflow-hidden rounded-card border border-fio bg-branco">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-semibold text-marinho [&::-webkit-details-marker]:hidden">
              <span>
                Próximos 7 dias
                <span className="ml-1.5 text-[12px] font-normal text-texto2">
                  {rowsBySection.upcoming.length}
                </span>
              </span>
              <ChevronDown aria-hidden="true" size={16} />
            </summary>
            <div className="border-t border-fio">
              {rowsBySection.upcoming.map((task) => (
                <TaskRow
                  allScope={data.scope === 'todas'}
                  key={task.id}
                  now={now}
                  onComplete={(item) => void setTaskStatus(item, 'done')}
                  onOpen={(item) => updateQuery({ tarefa: item.id })}
                  pendingTaskId={pendingTaskId}
                  selected={selectedTaskId === task.id}
                  task={task}
                />
              ))}
            </div>
          </details>
        ) : null}
        {selectedTask ? (
          <TaskDetailsPanel
            autoLostDays={data.autoLostDays}
            onComplete={(task) => void setTaskStatus(task, 'done')}
            onClose={() => updateQuery({ tarefa: null })}
            onEdit={openEditTask}
            onOpenLost={() => setLostTask(selectedTask)}
            onOpenMessage={openConversation}
            onReopen={(task) => void setTaskStatus(task, 'open')}
            pendingTaskId={pendingTaskId}
            storeName={data.storeName}
            task={selectedTask}
          />
        ) : null}
      </div>

      {taskError ? (
        <p
          className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-control bg-alerta px-4 py-3 text-[13px] text-branco shadow-floating"
          role="alert"
        >
          {taskError}
        </p>
      ) : null}

      {undoTask ? (
        <div
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-control bg-marinho px-4 py-3 text-[13px] text-branco shadow-floating"
          role="status"
        >
          <span>Tarefa concluída</span>
          <span aria-hidden="true">·</span>
          <button
            className="font-semibold underline underline-offset-2"
            onClick={() => void setTaskStatus(undoTask, 'open')}
            disabled={pendingTaskId === undoTask.id}
            type="button"
          >
            Desfazer
          </button>
        </div>
      ) : null}

      <TaskDialog
        canReassign={data.canReassign}
        contact={fixedContact}
        currentUserId={data.currentUserId}
        onOpenChange={setTaskDialogOpen}
        onSuccess={(taskId) => {
          setTaskDialogOpen(false);
          setTaskToEdit(null);
          setFixedContact(undefined);
          updateQuery({ tarefa: taskId });
          router.refresh();
        }}
        open={taskDialogOpen}
        profiles={data.profiles}
        task={taskToEdit}
      />

      {selectedVisit ? (
        <VisitDetails
          onOpenChange={(open) => {
            if (!open) setSelectedVisit(null);
          }}
          onReschedule={() => {
            const visit = selectedVisit;
            setSelectedVisit(null);
            setVisitDialog({ mode: 'reschedule', visit });
          }}
          onUpdated={() => router.refresh()}
          open
          visit={selectedVisit}
        />
      ) : null}

      {visitDialog ? (
        <VisitDialog
          canReassign={data.visitDialogData.canReassign}
          currentUserId={data.visitDialogData.currentUserId}
          defaultM6Enabled={data.visitDialogData.defaultM6Enabled}
          holidays={data.visitDialogData.holidays}
          hours={data.visitDialogData.hours}
          m5At={data.visitDialogData.m5At}
          m5Enabled={data.visitDialogData.m5Enabled}
          m6MinutesBefore={data.visitDialogData.m6MinutesBefore}
          mode={visitDialog.mode}
          onOpenChange={(open) => {
            if (!open) setVisitDialog(null);
          }}
          onSuccess={() => {
            setVisitDialog(null);
            router.refresh();
          }}
          open
          profiles={data.visitDialogData.profiles}
          products={data.visitDialogData.products}
          visit={visitDialog.visit}
        />
      ) : null}

      {lostTask && lostContactData && data.lostReason ? (
        <LostDialog
          contact={lostContactData}
          initialReasonId={data.lostReason.id}
          onOpenChange={(open) => {
            if (!open) setLostTask(null);
          }}
          onSuccess={() => {
            setLostTask(null);
            router.refresh();
          }}
          open
          products={[]}
          reasons={[data.lostReason]}
        />
      ) : null}
    </section>
  );
}

function TaskSection({
  allScope,
  now,
  onComplete,
  onOpen,
  pendingTaskId,
  selectedTaskId,
  section,
  tasks,
}: {
  allScope: boolean;
  now: Date;
  onComplete: (task: TaskPageTask) => void;
  onOpen: (task: TaskPageTask) => void;
  pendingTaskId: string | null;
  selectedTaskId: string | null;
  section: SectionKey;
  tasks: TaskPageTask[];
}) {
  return (
    <section className="overflow-hidden rounded-card border border-fio bg-branco">
      <header className="flex items-center border-b border-fio px-4 py-3">
        <h2
          className={`text-[14px] font-semibold ${
            section === 'overdue' ? 'text-alerta' : 'text-marinho'
          }`}
        >
          {sectionLabels[section]}
          <span
            className={`ml-1.5 text-[12px] font-normal ${
              section === 'overdue' ? 'text-alerta' : 'text-texto2'
            }`}
          >
            {tasks.length}
          </span>
        </h2>
      </header>
      {tasks.map((task) => (
        <TaskRow
          allScope={allScope}
          key={task.id}
          now={now}
          onComplete={onComplete}
          onOpen={onOpen}
          pendingTaskId={pendingTaskId}
          selected={selectedTaskId === task.id}
          task={task}
        />
      ))}
    </section>
  );
}
