const messageEditWindowMs = 15 * 60 * 1000;
const messageDeleteWindowMs = 60 * 60 * 1000 * 60;

export type EditableConversationMessage = {
  created_at: string;
  direction: string;
  sender_kind: string;
  sender_user_id: string | null;
  status: string;
  type: string;
  provider_message_id?: string | null;
  body?: string | null;
  caption?: string | null;
  deleted_at?: string | null;
  deleted_by_user_id?: string | null;
};

export function wasRevokeRestoredForUser(
  previous:
    | Pick<EditableConversationMessage, 'deleted_at' | 'deleted_by_user_id'>
    | null
    | undefined,
  next:
    | Pick<EditableConversationMessage, 'deleted_at' | 'deleted_by_user_id'>
    | null
    | undefined,
  userId: string,
) {
  return Boolean(
    previous?.deleted_at &&
    previous.deleted_by_user_id === userId &&
    next?.deleted_at === null,
  );
}

export function canEditMessage(
  message: EditableConversationMessage,
  userId: string,
  now: number,
  canManageAll = false,
) {
  const createdAt = Date.parse(message.created_at);
  const ownMessage =
    message.sender_kind === 'user' && message.sender_user_id === userId;
  const editableMessage =
    message.direction === 'out' &&
    (ownMessage ||
      (canManageAll &&
        ['user', 'ai', 'automation'].includes(message.sender_kind)));
  return (
    editableMessage &&
    (message.deleted_at ?? null) === null &&
    (message.type === 'text' ||
      (['image', 'video', 'document'].includes(message.type) &&
        message.caption !== undefined)) &&
    ['sent', 'delivered', 'read'].includes(message.status) &&
    Boolean(message.provider_message_id) &&
    Number.isFinite(createdAt) &&
    now >= createdAt &&
    now - createdAt <= messageEditWindowMs
  );
}

export function canDeleteMessage(
  message: EditableConversationMessage,
  userId: string,
  now: number,
  canManageAll = false,
) {
  const createdAt = Date.parse(message.created_at);
  const ownMessage =
    message.sender_kind === 'user' && message.sender_user_id === userId;
  return (
    message.direction === 'out' &&
    (ownMessage ||
      (canManageAll &&
        ['user', 'ai', 'automation'].includes(message.sender_kind))) &&
    (message.deleted_at ?? null) === null &&
    ['sent', 'delivered', 'read'].includes(message.status) &&
    Boolean(message.provider_message_id) &&
    Number.isFinite(createdAt) &&
    now >= createdAt &&
    now - createdAt <= messageDeleteWindowMs
  );
}
