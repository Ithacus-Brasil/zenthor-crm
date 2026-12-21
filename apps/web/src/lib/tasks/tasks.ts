import type { Database } from '@zenthor/db';
import {
  formatVisitTime,
  TIMEZONE,
  zonedLocalDayKey,
  zonedLocalTimeToDate,
} from '@zenthor/core';
import {
  resolveQuickReply,
  type QuickReplyContext,
  type QuickReplyResolution,
} from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';

type TaskType = Database['public']['Enums']['task_type'];
type TaskOrigin = Database['public']['Enums']['task_origin'];

export type TaskAutomationImageCode = 'M7' | 'M8' | 'M9' | 'M10' | 'M11';

export function taskAutomationImageCode(
  origin: TaskOrigin | null | undefined,
): TaskAutomationImageCode | null {
  switch (origin) {
    case 'post_visit':
      return 'M7';
    case 'no_show':
      return 'M8';
    case 'cadence':
      return 'M9';
    case 'recovery':
      return 'M10';
    case 'back_in_stock':
      return 'M11';
    default:
      return null;
  }
}

export type TaskSection = 'overdue' | 'today' | 'upcoming';

export type TaskCounters = {
  overdue: number;
  today: number;
  upcoming: number;
};

export type TaskDueLabel = {
  label: string;
  tone: 'alerta' | 'atencao' | 'texto2';
};

export type TaskConversationChoice = {
  id: string;
  inbox: 'sales' | 'other';
};

type DisplayableTask = {
  assignee_id: string | null;
  due_at: string;
  id: string;
  origin: TaskOrigin;
  status: string;
  variant_id: string | null;
};

export type TaskDisplayItem<T extends DisplayableTask> =
  | { kind: 'task'; key: string; due_at: string; task: T }
  | {
      kind: 'back_in_stock_group';
      key: string;
      due_at: string;
      variant_id: string;
      assignee_id: string | null;
      tasks: T[];
    };

const timeZone = TIMEZONE;
const timePartsFormatter = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  timeZone,
});

function addDays(value: string, days: number) {
  const [year, month, day] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year!, month! - 1, day! + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
}

function dayMonth(value: string) {
  const [, month, day] = value.split('-');
  return `${day}/${month}`;
}

function timeParts(value: Date | string) {
  const parts = timePartsFormatter.formatToParts(
    typeof value === 'string' ? new Date(value) : value,
  );
  return {
    hour: parts.find((part) => part.type === 'hour')?.value ?? '00',
    minute: parts.find((part) => part.type === 'minute')?.value ?? '00',
  };
}

export function taskTodayRange(now = new Date()) {
  const today = zonedLocalDayKey(now);
  return {
    start: zonedLocalTimeToDate(today, '00:00').toISOString(),
    end: zonedLocalTimeToDate(addDays(today, 1), '00:00').toISOString(),
  };
}

export function nextTaskDueAt(now = new Date()) {
  const { hour, minute } = timeParts(now);
  const nextHalfHour =
    (Math.floor((Number(hour) * 60 + Number(minute)) / 30) + 1) * 30;
  const dayOffset = Math.floor(nextHalfHour / (24 * 60));
  const minuteOfDay = nextHalfHour % (24 * 60);
  const localDate = addDays(zonedLocalDayKey(now), dayOffset);
  const localTime = `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;

  return zonedLocalTimeToDate(localDate, localTime);
}

export function taskLocalDateTime(value: string) {
  const { hour, minute } = timeParts(value);
  return {
    date: zonedLocalDayKey(new Date(value)),
    time: `${hour}:${minute}`,
  };
}

export function taskVisitTimeLabel(value: string | null | undefined) {
  if (!value) return null;
  return formatVisitTime(new Date(value), TIMEZONE);
}

export function futureTaskVisitAt(
  value: string | null | undefined,
  now = new Date(),
) {
  return value && new Date(value).getTime() > now.getTime() ? value : null;
}

export function resolveTaskMessage(
  body: string,
  context: Omit<QuickReplyContext, 'time'> & {
    nextVisitAt?: string | null;
  },
): QuickReplyResolution {
  const { nextVisitAt, ...quickReplyContext } = context;
  return resolveQuickReply(body, {
    ...quickReplyContext,
    time: taskVisitTimeLabel(nextVisitAt),
  });
}

export function indexNextScheduledVisitTimes(
  visits: readonly { contact_id: string; starts_at: string }[],
  now = new Date(),
) {
  const nextVisitTimes = new Map<string, string>();
  for (const visit of [...visits].sort((first, second) =>
    first.starts_at.localeCompare(second.starts_at),
  )) {
    if (new Date(visit.starts_at).getTime() <= now.getTime()) continue;
    if (!nextVisitTimes.has(visit.contact_id)) {
      nextVisitTimes.set(visit.contact_id, visit.starts_at);
    }
  }
  return nextVisitTimes;
}

export function preferredTaskConversationId(
  conversations: readonly TaskConversationChoice[],
) {
  return (
    conversations.find((conversation) => conversation.inbox === 'sales')?.id ??
    conversations[0]?.id ??
    null
  );
}

export function groupBackInStockTasks<T extends DisplayableTask>(
  tasks: readonly T[],
): TaskDisplayItem<T>[] {
  const groups = new Map<string, T[]>();
  const individualItems: TaskDisplayItem<T>[] = [];

  for (const task of tasks) {
    if (
      task.status !== 'open' ||
      task.origin !== 'back_in_stock' ||
      !task.variant_id
    ) {
      individualItems.push({
        kind: 'task',
        key: task.id,
        due_at: task.due_at,
        task,
      });
      continue;
    }

    const key = `back-in-stock:${task.variant_id}:${task.assignee_id ?? 'none'}`;
    const group = groups.get(key) ?? [];
    group.push(task);
    groups.set(key, group);
  }

  const groupItems: TaskDisplayItem<T>[] = Array.from(
    groups,
    ([key, groupTasks]) => {
      const sortedTasks = [...groupTasks].sort((first, second) =>
        first.due_at.localeCompare(second.due_at),
      );
      return {
        kind: 'back_in_stock_group',
        key,
        due_at: sortedTasks[0]!.due_at,
        variant_id: sortedTasks[0]!.variant_id!,
        assignee_id: sortedTasks[0]!.assignee_id,
        tasks: sortedTasks,
      };
    },
  );

  return [...individualItems, ...groupItems].sort((first, second) =>
    first.due_at.localeCompare(second.due_at),
  );
}

export function recoveryLostDate(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone,
  }).format(new Date(value));
}

export function taskConversationMatches(
  taskContactId: string | null,
  selectedContactId: string,
  selectedConversationId: string,
  conversations: readonly TaskConversationChoice[],
) {
  return (
    taskContactId === selectedContactId &&
    preferredTaskConversationId(conversations) === selectedConversationId
  );
}

export function taskSection(
  dueAt: string,
  now = new Date(),
): TaskSection | null {
  const dueDate = zonedLocalDayKey(new Date(dueAt));
  const today = zonedLocalDayKey(now);
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  if (dueDate <= addDays(today, 7)) return 'upcoming';
  return null;
}

export function taskDueLabel(dueAt: string, now = new Date()): TaskDueLabel {
  const dueDate = zonedLocalDayKey(new Date(dueAt));
  const today = zonedLocalDayKey(now);

  if (dueDate < today) {
    return {
      label:
        dueDate === addDays(today, -1)
          ? 'Venceu ontem'
          : `Venceu ${dayMonth(dueDate)}`,
      tone: 'alerta',
    };
  }

  const { hour, minute } = timeParts(dueAt);
  if (dueDate === today) {
    return {
      label: hour === '00' && minute === '00' ? 'Hoje' : `${hour}:${minute}`,
      tone: new Date(dueAt).getTime() <= now.getTime() ? 'atencao' : 'texto2',
    };
  }

  return {
    label: `${dayMonth(dueDate)} ${hour}:${minute}`,
    tone: 'texto2',
  };
}

export function taskTypeLabel(type: TaskType) {
  switch (type) {
    case 'call':
      return 'Ligação';
    case 'whatsapp':
      return 'WhatsApp';
    case 'visit':
      return 'Visita';
    case 'other':
      return 'Outro';
  }
}

export function taskOriginLabel(origin: TaskOrigin, type: TaskType) {
  if (origin === 'cadence') return 'Follow-up';
  if (origin === 'recovery') return ptBR.tasks.origins.recovery;
  if (origin === 'post_visit') return 'Pós-visita';
  if (origin === 'no_show' || origin === 'reschedule') return 'Reagendar';
  if (origin === 'back_in_stock') return ptBR.tasks.origins.backInStock;
  return taskTypeLabel(type);
}

export function taskCounters(
  tasks: readonly { due_at: string; status: string }[],
  now = new Date(),
): TaskCounters {
  return tasks.reduce<TaskCounters>(
    (counts, task) => {
      if (task.status !== 'open') return counts;
      const section = taskSection(task.due_at, now);
      if (section) counts[section] += 1;
      return counts;
    },
    { overdue: 0, today: 0, upcoming: 0 },
  );
}
