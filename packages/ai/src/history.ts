import type { ChatMessage } from './provider.js';
import type { HistoryMessage } from './config-snapshot.js';

export type HistoryOptions = {
  maxMessages?: number;
  maxImages?: number;
};

function appendCaption(label: string, caption: string | null): string {
  return caption?.trim() ? `${label} ${caption.trim()}` : label;
}

function mediaLabel(type: string): string {
  switch (type) {
    case 'image':
      return '[Foto enviada pela loja]';
    case 'audio':
      return '[Áudio enviado pela loja]';
    case 'video':
      return '[Vídeo enviado pela loja]';
    case 'document':
      return '[Documento enviado pela loja]';
    case 'location':
      return '[Localização enviada pela loja]';
    default:
      return '[Mídia enviada pela loja]';
  }
}

function messageContent(
  message: HistoryMessage,
  includeImage: boolean,
): string | NonNullable<ChatMessage['content']> {
  if (
    message.direction === 'out' &&
    ['image', 'audio', 'video', 'document', 'location'].includes(message.type)
  ) {
    return appendCaption(mediaLabel(message.type), message.caption);
  }

  switch (message.type) {
    case 'image':
      if (includeImage && message.imageUrl) {
        return [
          {
            type: 'text',
            text: message.caption?.trim() || '[Foto enviada pelo cliente]',
          },
          { type: 'image_url', url: message.imageUrl },
        ];
      }
      return appendCaption('[Foto enviada pelo cliente]', message.caption);
    case 'audio':
      return message.transcript?.trim()
        ? `[Áudio transcrito] ${message.transcript.trim()}`
        : '[Áudio sem transcrição]';
    case 'video':
      return appendCaption('[Vídeo]', message.caption);
    case 'document':
      return appendCaption('[Documento]', message.caption);
    case 'location':
      return '[Localização enviada]';
    case 'sticker':
    case 'reaction':
    case 'unsupported':
      return '';
    default:
      return message.body ?? message.caption ?? '';
  }
}

export function buildConversationMessages(
  history: HistoryMessage[],
  { maxMessages = 30, maxImages = 3 }: HistoryOptions = {},
): ChatMessage[] {
  const recentHistory =
    maxMessages > 0
      ? history
          .filter((message) => !message.deletedAt)
          .sort(
            (left, right) =>
              Date.parse(left.createdAt) - Date.parse(right.createdAt),
          )
          .slice(-maxMessages)
      : [];
  const imageIndexes = recentHistory
    .map((message, index) =>
      message.direction === 'in' && message.type === 'image' && message.imageUrl
        ? index
        : -1,
    )
    .filter((index) => index >= 0);
  const includedImageIndexes =
    maxImages > 0 ? imageIndexes.slice(-maxImages) : [];
  const recentImages = new Set(includedImageIndexes);
  const result: ChatMessage[] = [];

  for (const [index, message] of recentHistory.entries()) {
    if (
      message.senderKind === 'system' ||
      (message.direction === 'out' &&
        !['ai', 'automation', 'user'].includes(message.senderKind))
    ) {
      continue;
    }

    const content = messageContent(message, recentImages.has(index));
    if (content === '') continue;

    const role = message.direction === 'in' ? 'user' : 'assistant';
    const previous = result.at(-1);
    if (
      typeof content === 'string' &&
      previous?.role === role &&
      typeof previous.content === 'string'
    ) {
      previous.content = `${previous.content}\n${content}`;
      continue;
    }
    if (role === 'assistant') {
      if (typeof content !== 'string') continue;
      result.push({ role: 'assistant', content });
    } else {
      result.push({ role: 'user', content });
    }
  }

  return result;
}
