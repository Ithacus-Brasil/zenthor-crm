const messageEditWindowMs = 15 * 60 * 1000;

export type EditableConversationMessage = {
  created_at: string;
  direction: string;
  sender_kind: string;
  sender_user_id: string | null;
  status: string;
  type: string;
  provider_message_id?: string | null;
};

export function canEditMessage(
  message: EditableConversationMessage,
  userId: string,
  now: number,
) {
  const createdAt = Date.parse(message.created_at);
  return (
    message.direction === 'out' &&
    message.sender_kind === 'user' &&
    message.sender_user_id === userId &&
    message.type === 'text' &&
    ['sent', 'delivered', 'read'].includes(message.status) &&
    Boolean(message.provider_message_id) &&
    Number.isFinite(createdAt) &&
    now >= createdAt &&
    now - createdAt <= messageEditWindowMs
  );
}
