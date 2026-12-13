import type { Database } from '@zenthor/db';
import { zonedLocalDayKey, zonedLocalTimeToDate } from '@zenthor/core';
import {
  resolveQuickReply,
  type QuickReplyContext,
  type QuickReplyResolution,
} from '@/lib/conversations/quick-replies';

type TaskType = Database['public']['Enums']['task_type'];
type TaskOrigin = Database['public']['Enums']['task_origin'];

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

const timeZone = 'America/Sao_Paulo';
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
  const { hour, minute } = timeParts(value);
  return `${Number(hour)}h${minute === '00' ? '' : minute}`;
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
  if (origin === 'recovery') return 'Retomada';
  if (origin === 'post_visit') return 'Pós-visita';
  if (origin === 'no_show' || origin === 'reschedule') return 'Reagendar';
  if (origin === 'back_in_stock') return 'Volta ao estoque';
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
