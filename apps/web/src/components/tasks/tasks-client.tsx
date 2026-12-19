'use client';

import {
  CalendarDays,
  Check,
  CircleCheck,
  ChevronDown,
  Pencil,
  SearchX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  updateTaskStatusAction,
  updateTaskStatusesAction,
} from '@/app/(app)/tarefas/actions';
import { LostDialog } from '@/components/pipeline/lost-dialog';
import { VisitDetails } from '@/components/visits/visit-details';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DemoBadge } from '@/components/ui/demo-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoStrip } from '@/components/ui/modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Tag } from '@/components/ui/tag';
import type { PipelineCardData } from '@/lib/pipeline/page-data';
import {
  resolveTaskMessage,
  groupBackInStockTasks,
  recoveryLostDate,
  taskCounters,
  taskDueLabel,
  taskOriginLabel,
  taskSection,
  taskTypeLabel,
} from '@/lib/tasks/tasks';
import type { TaskDisplayItem } from '@/lib/tasks/tasks';
import type { TaskPageData, TaskPageTask } from '@/lib/tasks/page-data';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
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

const rowClassName =
  'flex items-center gap-3 border-b border-fio px-4 py-2.5 transition-colors last:border-b-0';
const rowMetaClassName =
  'mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-size-caption text-texto2';

const panelClassName =
  'fixed inset-y-0 right-0 z-30 flex h-screen w-task-sidebar max-w-app-viewport flex-col gap-3.5 overflow-y-auto border-l border-fio bg-branco p-5';
const panelTitleClassName =
  'text-size-card-subtitle font-semibold text-marinho';
const panelCloseClassName = '-mr-1.5 -mt-1.5 size-8 shrink-0';

const sectionCardClassName =
  'overflow-hidden rounded-card border border-fio bg-branco';
const sectionHeaderClassName =
  'flex items-center border-b border-fio px-4 py-2.5';

function counterToneClass(section: SectionKey, count: number) {
  if (section === 'overdue') return count > 0 ? 'text-alerta' : 'text-marinho';
  if (section === 'upcoming') return 'text-texto2';
  return 'text-marinho';
}

function rowStateClassName(selected: boolean) {
  return selected ? 'bg-faixa/45' : 'bg-branco hover:bg-linha-hover';
}

function TaskSectionHeading({
  count,
  tone = 'default',
  title,
}: {
  count: number;
  tone?: 'default' | 'alerta';
  title: string;
}) {
  return (
    <h2
      className={cn(
        'text-card-label',
        tone === 'alerta' ? 'text-alerta' : 'text-marinho',
      )}
    >
      {title}
      <span className="ml-2 text-size-caption font-normal text-texto2">
        {count}
      </span>
    </h2>
  );
}

function messageSource(task: TaskPageTask) {
  const templateName =
    task.origin === 'cadence'
      ? 'Follow-up de negociação'
      : task.origin === 'recovery'
        ? ptBR.tasks.messageSource.recovery
        : task.origin === 'back_in_stock'
          ? ptBR.tasks.messageSource.backInStock
          : task.origin === 'post_visit'
            ? 'Pós-visita'
            : task.origin === 'no_show'
              ? 'Não compareceu'
              : null;
  return templateName
    ? ptBR.tasks.messageSource.template.replace('{source}', templateName)
    : ptBR.tasks.messageSource.genericTemplate;
}

function lostContact(task: TaskPageTask): PipelineCardData | null {
  if (!task.contact) return null;
  const contact = task.contact;
  return {
    id: contact.id,
    isDemo: contact.isDemo,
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
      className={cn(rowClassName, rowStateClassName(selected))}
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
        className="-mx-2"
        disabled={pendingTaskId === task.id}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={() => onComplete(task)}
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'truncate text-size-body font-medium',
            task.status === 'done'
              ? 'text-texto2 line-through'
              : 'text-marinho',
          )}
          data-slot="task-row-title"
        >
          {task.title}
        </p>
        <div className={rowMetaClassName} data-slot="task-row-meta">
          <Tag>{taskOriginLabel(task.origin, task.type)}</Tag>
          {task.priority === 'high' ? (
            <Tag className="shrink-0 bg-atencao/10 text-atencao">Alta</Tag>
          ) : null}
          <span className="flex min-w-0 items-center gap-1">
            <span className="min-w-0 truncate">
              {contactLabel(task) ?? 'Sem contato'}
            </span>
            {task.isDemo || task.contact?.isDemo ? <DemoBadge /> : null}
            <span className="min-w-0 truncate">
              {task.contact?.modelName
                ? ` · ${
                    task.origin === 'recovery'
                      ? (task.contact.modelLabel ?? task.contact.modelName)
                      : task.contact.modelName
                  }`
                : ''}
              {task.origin === 'recovery' && task.contact?.lostAt
                ? ` · ${ptBR.tasks.recovery.lostDate.replace(
                    '{date}',
                    recoveryLostDate(task.contact.lostAt),
                  )}`
                : task.origin !== 'recovery' && task.contact?.stageName
                  ? ` · ${task.contact.stageName.toLocaleLowerCase('pt-BR')}`
                  : ''}
              {allScope && task.assigneeName ? ` · ${task.assigneeName}` : ''}
            </span>
          </span>
        </div>
      </div>
      <p
        className={cn(
          'shrink-0 text-size-caption font-medium',
          dueToneClass(due.tone),
        )}
        data-slot="task-row-due"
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

type BackInStockTaskGroup = Extract<
  TaskDisplayItem<TaskPageTask>,
  { kind: 'back_in_stock_group' }
>;

function backInStockLabel(group: BackInStockTaskGroup) {
  const variant = group.tasks[0]?.variant;
  if (!variant) {
    return (
      group.tasks[0]?.title.replace(/ voltou ao estoque$/, '') ??
      ptBR.tasks.origins.backInStock
    );
  }
  const model = [variant.model, variant.version].filter(Boolean).join(' ');
  return `${model} ${variant.color.toLocaleLowerCase('pt-BR')}`;
}

function backInStockMeta(count: number) {
  return (
    count === 1
      ? ptBR.tasks.backInStock.metaSingular
      : ptBR.tasks.backInStock.metaPlural
  ).replace('{count}', String(count));
}

function BackInStockGroupRow({
  allScope,
  group,
  now,
  onComplete,
  onOpen,
  pendingTaskId,
  selected,
}: {
  allScope: boolean;
  group: BackInStockTaskGroup;
  now: Date;
  onComplete: (group: BackInStockTaskGroup) => void;
  onOpen: (group: BackInStockTaskGroup) => void;
  pendingTaskId: string | null;
  selected: boolean;
}) {
  const count = group.tasks.length;
  const title = ptBR.tasks.backInStock.rowTitle
    .replace('{label}', backInStockLabel(group))
    .replace('{count}', String(count))
    .replace(
      '{customerWord}',
      count === 1
        ? ptBR.tasks.backInStock.customerSingular
        : ptBR.tasks.backInStock.customerPlural,
    );
  const due = taskDueLabel(group.due_at, now);
  const dueToday = taskSection(group.due_at, now) === 'today';
  const pending = pendingTaskId === group.key;
  const accessibleTitle = ptBR.tasks.backInStock.rowAccessibleName.replace(
    '{title}',
    title,
  );

  return (
    <div
      aria-label={accessibleTitle}
      aria-pressed={selected}
      className={cn(rowClassName, rowStateClassName(selected))}
      onClick={() => onOpen(group)}
      onKeyDown={(event) => {
        if (
          event.target === event.currentTarget &&
          (event.key === 'Enter' || event.key === ' ')
        ) {
          event.preventDefault();
          onOpen(group);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <Checkbox
        aria-label={ptBR.tasks.backInStock.completeAccessibleName.replace(
          '{title}',
          title,
        )}
        checked={false}
        className="-mx-2"
        disabled={pending}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={() => onComplete(group)}
      />
      <div className="min-w-0 flex-1">
        <p
          className="truncate text-size-body font-medium text-marinho"
          data-slot="task-row-title"
        >
          {title}
        </p>
        <div className={rowMetaClassName} data-slot="task-row-meta">
          <Tag>{ptBR.tasks.origins.backInStock}</Tag>
          <span className="min-w-0 truncate">
            {backInStockMeta(count)}
            {allScope && group.tasks[0]?.assigneeName
              ? ` · ${group.tasks[0].assigneeName}`
              : ''}
          </span>
        </div>
      </div>
      <p
        className={cn(
          'shrink-0 text-size-caption font-medium',
          dueToday ? 'text-texto2' : dueToneClass(due.tone),
        )}
        data-slot="task-row-due"
      >
        {dueToday ? 'Hoje' : due.label}
      </p>
      <Button
        disabled={pending}
        onClick={(event) => {
          event.stopPropagation();
          onOpen(group);
        }}
        type="button"
        variant="secondary"
      >
        {ptBR.tasks.backInStock.viewCustomers}
      </Button>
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
    <div className={cn(rowClassName, 'bg-branco')} data-slot="today-visit">
      <span className="-mx-2 flex size-8 shrink-0 items-center justify-center text-texto2">
        <CalendarDays aria-hidden="true" size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-size-body font-medium text-marinho">
          <span className="truncate">Visita: {contactName}</span>
          {visit.contact?.isDemo ? <DemoBadge /> : null}
        </p>
        <div className={rowMetaClassName}>
          <Tag>Visita agendada</Tag>
          <span className="min-w-0 truncate">
            {visit.productModel ?? 'Sem modelo'} · com {visit.sellerName ?? '—'}
          </span>
        </div>
      </div>
      <p className="shrink-0 text-size-caption font-medium text-texto2">
        {taskTime(visit.starts_at)}
      </p>
      <Button onClick={() => onOpen(visit)} type="button" variant="secondary">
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
      className={panelClassName}
      data-slot="task-details"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {suggestedMessage ? (
            <>
              <h2 className={panelTitleClassName}>Mensagem sugerida</h2>
              <p className="mt-3.5 break-words text-section-subtitle">
                {task.title} · {contactLabel(task) ?? 'Contato'}
              </p>
            </>
          ) : (
            <>
              <Tag>{taskOriginLabel(task.origin, task.type)}</Tag>
              <h2 className={cn('mt-2 break-words', panelTitleClassName)}>
                {task.title}
              </h2>
            </>
          )}
        </div>
        <Button
          aria-label={ptBR.tasks.backInStock.closePanel}
          className={panelCloseClassName}
          onClick={onClose}
          iconOnly={X}
          type="button"
          variant="ghost"
        />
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
            <section className="flex flex-col gap-3.5">
              <div className="whitespace-pre-wrap rounded-control bg-faixa px-3.5 py-3 text-size-body text-marinho">
                {message.text}
              </div>
              <p className="text-meta">{messageSource(task)}</p>
              <div className="flex flex-col gap-2">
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
              </div>
              {task.isFinalCadenceStep ? (
                <p className="text-meta">
                  Sem resposta {autoLostDays} dias depois deste último
                  follow-up, o negócio vai sozinho para Perdido, com motivo
                  &quot;Parou de responder&quot;.
                </p>
              ) : null}
            </section>
          ) : (
            <dl className="space-y-3 border-y border-fio py-3 text-size-label">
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
                        className="inline-flex items-center gap-2 underline underline-offset-2"
                        href={`/contatos/${task.contact_id}`}
                      >
                        {contactLabel(task) ?? 'Contato restrito'}
                        {task.contact.isDemo ? <DemoBadge /> : null}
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
            <div className="flex flex-col gap-3.5">
              <Button
                className="w-full"
                onClick={onOpenLost}
                type="button"
                variant="secondary"
              >
                Marcar como perdido (parou de responder)
              </Button>
              <p className="text-meta">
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
                iconLeft={Pencil}
              >
                Editar
              </Button>
              {task.status === 'open' ? (
                <Button
                  className="w-full"
                  disabled={pendingTaskId === task.id}
                  onClick={() => onComplete(task)}
                  type="button"
                  iconLeft={Check}
                >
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

function BackInStockDetailsPanel({
  group,
  onClose,
  onOpenMessage,
  pendingTaskId,
}: {
  group: BackInStockTaskGroup;
  onClose: () => void;
  onOpenMessage: (task: TaskPageTask) => void;
  pendingTaskId: string | null;
}) {
  const count = group.tasks.length;

  return (
    <aside
      aria-label={ptBR.tasks.backInStock.customersPanel}
      className={panelClassName}
      data-slot="task-details"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Tag>{ptBR.tasks.origins.backInStock}</Tag>
          <h2 className={cn('mt-2 break-words', panelTitleClassName)}>
            {backInStockLabel(group)} {ptBR.tasks.backInStock.returnedTitle}
          </h2>
          <p className="mt-1 text-section-subtitle">{backInStockMeta(count)}</p>
        </div>
        <Button
          aria-label="Fechar detalhes da tarefa"
          className={panelCloseClassName}
          onClick={onClose}
          iconOnly={X}
          type="button"
          variant="ghost"
        />
      </div>

      <ul className="divide-y divide-fio border-y border-fio">
        {group.tasks.map((task) => {
          const disabledReason = task.contact?.optOut
            ? ptBR.tasks.backInStock.optedOut
            : !task.conversationId
              ? task.contact
                ? ptBR.tasks.backInStock.noConversation
                : ptBR.tasks.backInStock.restrictedContact
              : null;
          return (
            <li className="space-y-2 py-3" key={task.id}>
              <div className="min-w-0">
                <p className="flex min-w-0 items-center gap-2 text-size-label font-medium text-marinho">
                  {contactLabel(task) ??
                    ptBR.tasks.backInStock.restrictedContact}
                  {task.contact?.isDemo ? <DemoBadge /> : null}
                </p>
                {task.contact?.phone ? (
                  <p className="text-size-caption text-texto2">
                    {task.contact.phone}
                  </p>
                ) : null}
                {disabledReason ? (
                  <p className="mt-1 text-meta text-texto2">{disabledReason}</p>
                ) : null}
              </div>
              <Button
                className="w-full"
                disabled={
                  Boolean(disabledReason) ||
                  pendingTaskId === group.key ||
                  pendingTaskId === task.id
                }
                onClick={() => onOpenMessage(task)}
                title={disabledReason ?? undefined}
                type="button"
                variant="secondary"
              >
                {ptBR.tasks.backInStock.sendMessage}
              </Button>
            </li>
          );
        })}
      </ul>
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
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [undoTasks, setUndoTasks] = useState<{
    tasks: TaskPageTask[];
    grouped: boolean;
    groupKey: string | null;
    partial: boolean;
  } | null>(null);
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
  const displayItems = useMemo(
    () => groupBackInStockTasks(data.tasks),
    [data.tasks],
  );
  const counters = taskCounters(
    displayItems.map((item) => ({
      due_at: item.due_at,
      status: item.kind === 'task' ? item.task.status : 'open',
    })),
    now,
  );
  const rowsBySection = useMemo(
    () => ({
      overdue: displayItems.filter(
        (item) => taskSection(item.due_at, now) === 'overdue',
      ),
      today: displayItems.filter(
        (item) => taskSection(item.due_at, now) === 'today',
      ),
      upcoming: displayItems.filter(
        (item) => taskSection(item.due_at, now) === 'upcoming',
      ),
    }),
    [displayItems, now],
  );
  const selectedGroup = displayItems.find(
    (item): item is BackInStockTaskGroup =>
      item.kind === 'back_in_stock_group' && item.key === selectedGroupKey,
  );
  const showEmpty =
    rowsBySection.overdue.length === 0 &&
    rowsBySection.today.length === 0 &&
    rowsBySection.upcoming.length === 0 &&
    data.visits.length === 0;
  const hasActiveFilters = searchParams.get('escopo') === 'todas';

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

  async function setTaskStatuses(
    tasks: TaskPageTask[],
    status: 'open' | 'done',
    grouped: boolean,
    groupKey: string | null = null,
  ) {
    const pendingId = groupKey ?? tasks[0]?.id ?? null;
    setPendingTaskId(pendingId);
    let result:
      | Awaited<ReturnType<typeof updateTaskStatusAction>>
      | Awaited<ReturnType<typeof updateTaskStatusesAction>>;
    try {
      result = grouped
        ? await updateTaskStatusesAction(
            tasks.map(({ id }) => id),
            status,
          )
        : await updateTaskStatusAction(tasks[0]!.id, status);
    } catch {
      notify.error(ptBR.tasks.statusUpdateError);
      setPendingTaskId(null);
      return;
    }
    setPendingTaskId(null);
    if ('error' in result) {
      notify.error(result.error);
      setUndoTasks(null);
      return;
    }
    const updatedIds = grouped
      ? 'updatedIds' in result && Array.isArray(result.updatedIds)
        ? result.updatedIds.filter((id): id is string => typeof id === 'string')
        : []
      : tasks.map(({ id }) => id);
    const updatedTasks = tasks.filter(({ id }) => updatedIds.includes(id));
    if (updatedTasks.length === 0) {
      notify.error(ptBR.tasks.statusUpdateError);
      setUndoTasks(null);
      return;
    }
    const partial = updatedTasks.length < tasks.length;
    if (partial) {
      notify.error(ptBR.tasks.partialStatusUpdate);
    } else {
      notify.success(
        status === 'done' ? ptBR.tasks.completed : ptBR.tasks.reopened,
      );
    }
    if (status === 'done') {
      if (grouped) setSelectedGroupKey(null);
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
      setUndoTasks({ tasks: updatedTasks, grouped, groupKey, partial });
      undoTimer.current = window.setTimeout(() => {
        setUndoTasks(null);
        undoTimer.current = null;
      }, 5000);
    } else {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
      setUndoTasks(null);
    }
    router.refresh();
  }

  function setTaskStatus(task: TaskPageTask, status: 'open' | 'done') {
    return setTaskStatuses([task], status, false);
  }

  function setTaskGroupStatus(
    group: BackInStockTaskGroup,
    status: 'open' | 'done',
  ) {
    return setTaskStatuses(group.tasks, status, true, group.key);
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

  function openTask(task: TaskPageTask) {
    setSelectedGroupKey(null);
    updateQuery({ tarefa: task.id });
  }

  function openBackInStockGroup(group: BackInStockTaskGroup) {
    setSelectedGroupKey(group.key);
    updateQuery({ tarefa: null });
  }

  const headingDate = dateHeading(now);
  const lostContactData = lostTask ? lostContact(lostTask) : null;

  return (
    <section
      className={cn(
        'flex h-full min-h-0 flex-col gap-3.5',
        (selectedTask || selectedGroup) && 'lg:pr-task-detail-panel-reserved',
      )}
      data-slot="tasks-page"
    >
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-page-title text-marinho">Meu dia</h1>
          <p className="mt-0.5 text-size-label text-texto2">
            {headingDate} ·{' '}
            {data.scope === 'todas'
              ? ptBR.tasks.scope.allSellers
              : data.currentUserName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {data.canViewAll ? (
            <SegmentedControl
              aria-label={ptBR.tasks.scope.ariaLabel}
              onValueChange={(scope) => updateQuery({ escopo: scope })}
              options={[
                { value: 'minhas', label: ptBR.tasks.scope.mine },
                { value: 'todas', label: ptBR.tasks.scope.all },
              ]}
              value={data.scope}
            />
          ) : null}
          <Button onClick={() => openNewTask()} type="button">
            {ptBR.tasks.newTask}
          </Button>
        </div>
      </header>

      <div
        aria-label="Resumo das tarefas"
        className="flex flex-wrap gap-2.5"
        data-slot="task-counters"
      >
        {(['overdue', 'today', 'upcoming'] as const).map((section) => (
          <div
            className="inline-flex h-9.5 items-center gap-1.5 rounded-control border border-fio bg-branco px-3"
            key={section}
          >
            <span
              className={cn(
                'text-size-section-title font-semibold leading-5',
                counterToneClass(section, counters[section]),
              )}
            >
              {counters[section]}
            </span>
            <span className="text-size-label text-texto2">
              {counterLabels[section]}
            </span>
          </div>
        ))}
      </div>

      <div
        className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto"
        data-layout-scroll
      >
        {showEmpty ? (
          <div
            className="rounded-card border border-fio bg-branco"
            data-slot="tasks-empty"
          >
            <EmptyState
              action={
                hasActiveFilters ? (
                  <Button
                    onClick={() => updateQuery({ escopo: null, tarefa: null })}
                    variant="secondary"
                  >
                    {ptBR.tasks.emptyStates.clearFilters}
                  </Button>
                ) : (
                  <Button onClick={() => openNewTask()} type="button">
                    {ptBR.tasks.newTask}
                  </Button>
                )
              }
              description={
                hasActiveFilters
                  ? ptBR.tasks.emptyStates.noResultsDescription
                  : ptBR.tasks.emptyStates.noTasksDescription
              }
              icon={hasActiveFilters ? SearchX : CircleCheck}
              title={
                hasActiveFilters
                  ? ptBR.tasks.emptyStates.noResultsTitle
                  : ptBR.tasks.emptyStates.noTasksTitle
              }
            />
          </div>
        ) : null}

        {rowsBySection.overdue.length > 0 ? (
          <TaskSection
            allScope={data.scope === 'todas'}
            now={now}
            onComplete={(task) => void setTaskStatus(task, 'done')}
            onCompleteGroup={(group) => void setTaskGroupStatus(group, 'done')}
            onOpenGroup={openBackInStockGroup}
            onOpen={openTask}
            pendingTaskId={pendingTaskId}
            selectedGroupKey={selectedGroupKey}
            selectedTaskId={selectedTaskId}
            section="overdue"
            taskCount={rowsBySection.overdue.length}
            items={rowsBySection.overdue}
          />
        ) : null}

        {rowsBySection.today.length > 0 || data.visits.length > 0 ? (
          <section className={sectionCardClassName}>
            <header className={sectionHeaderClassName}>
              <TaskSectionHeading
                count={rowsBySection.today.length + data.visits.length}
                title={sectionLabels.today}
              />
            </header>
            {[
              ...rowsBySection.today.map((item) => ({
                kind: 'task' as const,
                at: item.due_at,
                item,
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
                  row.item.kind === 'task' ? (
                    <TaskRow
                      allScope={data.scope === 'todas'}
                      key={row.item.key}
                      now={now}
                      onComplete={(task) => void setTaskStatus(task, 'done')}
                      onOpen={openTask}
                      pendingTaskId={pendingTaskId}
                      selected={selectedTaskId === row.item.task.id}
                      task={row.item.task}
                    />
                  ) : (
                    <BackInStockGroupRow
                      allScope={data.scope === 'todas'}
                      group={row.item}
                      key={row.item.key}
                      now={now}
                      onComplete={(group) =>
                        void setTaskGroupStatus(group, 'done')
                      }
                      onOpen={openBackInStockGroup}
                      pendingTaskId={pendingTaskId}
                      selected={selectedGroupKey === row.item.key}
                    />
                  )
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
          <details className={cn('group', sectionCardClassName)}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-card-label text-marinho hover:bg-linha-hover focus-visible:outline-none focus-visible:shadow-focus [&::-webkit-details-marker]:hidden">
              <span>
                {sectionLabels.upcoming}
                <span className="ml-2 text-size-caption font-normal text-texto2">
                  {rowsBySection.upcoming.length}
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className="text-texto2 transition-transform group-open:rotate-180"
                size={16}
              />
            </summary>
            <div className="border-t border-fio">
              {rowsBySection.upcoming.map((item) =>
                item.kind === 'task' ? (
                  <TaskRow
                    allScope={data.scope === 'todas'}
                    key={item.key}
                    now={now}
                    onComplete={(task) => void setTaskStatus(task, 'done')}
                    onOpen={openTask}
                    pendingTaskId={pendingTaskId}
                    selected={selectedTaskId === item.task.id}
                    task={item.task}
                  />
                ) : (
                  <BackInStockGroupRow
                    allScope={data.scope === 'todas'}
                    group={item}
                    key={item.key}
                    now={now}
                    onComplete={(group) =>
                      void setTaskGroupStatus(group, 'done')
                    }
                    onOpen={openBackInStockGroup}
                    pendingTaskId={pendingTaskId}
                    selected={selectedGroupKey === item.key}
                  />
                ),
              )}
            </div>
          </details>
        ) : null}
        {selectedGroup ? (
          <BackInStockDetailsPanel
            group={selectedGroup}
            onClose={() => setSelectedGroupKey(null)}
            onOpenMessage={openConversation}
            pendingTaskId={pendingTaskId}
          />
        ) : selectedTask ? (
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

      {undoTasks ? (
        <div
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-control bg-marinho px-4 py-3 text-size-label text-branco shadow-floating"
          role="status"
        >
          <span>
            {undoTasks.partial
              ? ptBR.tasks.partialStatusUpdate
              : undoTasks.grouped
                ? 'Tarefas concluídas'
                : 'Tarefa concluída'}
          </span>
          <span aria-hidden="true">·</span>
          <button
            className="font-semibold underline underline-offset-2"
            onClick={() =>
              void setTaskStatuses(
                undoTasks.tasks,
                'open',
                undoTasks.grouped,
                undoTasks.groupKey,
              )
            }
            disabled={
              pendingTaskId === (undoTasks.groupKey ?? undoTasks.tasks[0]?.id)
            }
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
  onCompleteGroup,
  onOpenGroup,
  onOpen,
  pendingTaskId,
  selectedGroupKey,
  selectedTaskId,
  section,
  taskCount,
  items,
}: {
  allScope: boolean;
  now: Date;
  onComplete: (task: TaskPageTask) => void;
  onCompleteGroup: (group: BackInStockTaskGroup) => void;
  onOpenGroup: (group: BackInStockTaskGroup) => void;
  onOpen: (task: TaskPageTask) => void;
  pendingTaskId: string | null;
  selectedGroupKey: string | null;
  selectedTaskId: string | null;
  section: SectionKey;
  taskCount: number;
  items: TaskDisplayItem<TaskPageTask>[];
}) {
  return (
    <section className={sectionCardClassName}>
      <header className={sectionHeaderClassName}>
        <TaskSectionHeading
          count={taskCount}
          title={sectionLabels[section]}
          tone={section === 'overdue' ? 'alerta' : 'default'}
        />
      </header>
      {items.map((item) =>
        item.kind === 'task' ? (
          <TaskRow
            allScope={allScope}
            key={item.key}
            now={now}
            onComplete={onComplete}
            onOpen={onOpen}
            pendingTaskId={pendingTaskId}
            selected={selectedTaskId === item.task.id}
            task={item.task}
          />
        ) : (
          <BackInStockGroupRow
            allScope={allScope}
            group={item}
            key={item.key}
            now={now}
            onComplete={onCompleteGroup}
            onOpen={onOpenGroup}
            pendingTaskId={pendingTaskId}
            selected={selectedGroupKey === item.key}
          />
        ),
      )}
    </section>
  );
}
