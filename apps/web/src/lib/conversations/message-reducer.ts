import type { Database } from '@zenthor/db';

export type ConversationMessageStatus =
  Database['public']['Enums']['message_status'];

export type MessageMergeRecord = {
  id: string;
  client_id: string | null;
  created_at: string;
  seq?: number;
  status: ConversationMessageStatus;
  optimistic?: boolean;
};

const statusRank: Record<ConversationMessageStatus, number> = {
  queued: 0,
  sending: 1,
  sent: 2,
  delivered: 3,
  read: 4,
  failed: 5,
  received: 0,
};

function mergeStatus(
  current: ConversationMessageStatus,
  incoming: ConversationMessageStatus,
) {
  if (current === 'failed' && incoming === 'queued') return incoming;
  return statusRank[incoming] > statusRank[current] ? incoming : current;
}

function compareMessages(
  first: MessageMergeRecord,
  second: MessageMergeRecord,
) {
  const firstSequence = first.seq ?? Number.POSITIVE_INFINITY;
  const secondSequence = second.seq ?? Number.POSITIVE_INFINITY;

  return (
    first.created_at.localeCompare(second.created_at) ||
    (firstSequence === secondSequence
      ? first.id.localeCompare(second.id)
      : firstSequence - secondSequence)
  );
}

export function mergeRealtimeMessage<T extends MessageMergeRecord>(
  messages: readonly T[],
  incoming: T,
): T[] {
  const existingIndex = messages.findIndex(
    (message) =>
      message.id === incoming.id ||
      (incoming.client_id !== null && message.client_id === incoming.client_id),
  );

  if (existingIndex === -1) {
    return [...messages, incoming].sort(compareMessages);
  }

  const existing = messages[existingIndex]!;
  const merged = {
    ...existing,
    ...incoming,
    status: mergeStatus(existing.status, incoming.status),
    optimistic: incoming.optimistic ?? false,
  };

  return messages
    .map((message, index) => (index === existingIndex ? merged : message))
    .sort(compareMessages);
}
