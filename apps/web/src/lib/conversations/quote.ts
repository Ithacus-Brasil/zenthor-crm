import { ptBR } from '@/lib/i18n/pt-BR';
import type { ConversationMessageRow, QuotedMessagePreview } from './query';

export type ConversationReplyTarget = Pick<
  ConversationMessageRow,
  | 'id'
  | 'conversation_id'
  | 'direction'
  | 'sender_kind'
  | 'type'
  | 'body'
  | 'caption'
>;

export function quotedAuthorLabel(
  quoted: Pick<QuotedMessagePreview, 'direction' | 'sender_kind'>,
  contactName: string,
) {
  if (quoted.direction === 'in') return contactName;
  switch (quoted.sender_kind) {
    case 'ai':
      return ptBR.conversations.message.ai;
    case 'automation':
      return ptBR.conversations.message.automation;
    default:
      return ptBR.conversations.message.quotedStore;
  }
}

export function quotedMessageText(
  quoted: Pick<QuotedMessagePreview, 'type' | 'body' | 'caption'>,
) {
  return quoted.type === 'text'
    ? quoted.body
    : (quoted.caption ?? (quoted.type === 'audio' ? null : quoted.body));
}

export function quotedMessageSnippet(quoted: ConversationReplyTarget) {
  const text = quotedMessageText(quoted)?.trim().replace(/\s+/g, ' ');
  if (text) return text;

  switch (quoted.type) {
    case 'image':
      return ptBR.conversations.message.image;
    case 'video':
      return ptBR.conversations.message.video;
    case 'audio':
      return ptBR.conversations.message.audio;
    case 'document':
      return ptBR.conversations.message.document;
    case 'location':
      return ptBR.conversations.message.location;
    case 'sticker':
      return ptBR.conversations.message.sticker;
    default:
      return ptBR.conversations.message.unsupported;
  }
}
