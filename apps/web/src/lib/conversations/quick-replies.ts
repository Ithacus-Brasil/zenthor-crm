import {
  renderTemplate,
  type TemplatePreviewSegment,
  type TemplateRenderResult,
} from '@zenthor/core';
import type { Database } from '@zenthor/db';

export type QuickReplyRow = Pick<
  Database['public']['Tables']['quick_replies']['Row'],
  'id' | 'shortcut' | 'title' | 'body' | 'kind' | 'active' | 'position'
>;

export type QuickReplyContext = {
  contactName?: string | null;
  model?: string | null;
  storeName?: string | null;
  time?: string | null;
};

export type QuickReplyPreviewSegment = TemplatePreviewSegment;
export type QuickReplyResolution = TemplateRenderResult;

export type SlashToken = {
  start: number;
  end: number;
  query: string;
};

export type QuickReplyPopoverState = {
  open: boolean;
  highlightedIndex: number;
};

export type QuickReplyPopoverAction =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'move'; delta: -1 | 1; count: number };

const shortcutPattern = /^[a-z0-9_\-àáâãäçèéêëìíîïñòóôõöùúûü]{1,32}$/u;
const tokenCharacters = /^[a-z0-9_\-àáâãäçèéêëìíîïñòóôõöùúûü\p{M}]$/iu;

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function sortedQuickReplies(replies: readonly QuickReplyRow[]) {
  return replies
    .filter((reply) => reply.kind === 'quick_reply' && reply.active)
    .slice()
    .sort(compareQuickReplies);
}

function compareQuickReplies(first: QuickReplyRow, second: QuickReplyRow) {
  return (
    first.position - second.position ||
    first.title.localeCompare(second.title, 'pt-BR', {
      sensitivity: 'base',
    })
  );
}

export function filterQuickReplies(
  replies: readonly QuickReplyRow[],
  query: string,
  limit = 8,
) {
  const sorted = sortedQuickReplies(replies);
  const rawQuery = query.trim().normalize('NFC').toLocaleLowerCase('pt-BR');
  const normalizedQuery = normalizeSearch(rawQuery);
  if (!normalizedQuery) return sorted.slice(0, limit);

  return sorted
    .flatMap((reply) => {
      const shortcut = normalizeSearch(reply.shortcut);
      if (shortcut === normalizedQuery) {
        const rawShortcut = reply.shortcut
          .normalize('NFC')
          .toLocaleLowerCase('pt-BR');
        return [{ reply, rank: rawShortcut === rawQuery ? 0 : 1 }];
      }
      if (shortcut.startsWith(normalizedQuery)) return [{ reply, rank: 2 }];
      if (normalizeSearch(reply.title).includes(normalizedQuery)) {
        return [{ reply, rank: 3 }];
      }
      return [];
    })
    .sort(
      (first, second) =>
        first.rank - second.rank ||
        compareQuickReplies(first.reply, second.reply),
    )
    .slice(0, limit)
    .map(({ reply }) => reply);
}

export function detectSlashToken(
  value: string,
  caret = value.length,
): SlashToken | null {
  const position = Math.max(0, Math.min(caret, value.length));
  const prefix = value.slice(0, position);
  const match = /(?:^|\s)\/[a-z0-9_\-àáâãäçèéêëìíîïñòóôõöùúûü\p{M}]*$/iu.exec(
    prefix,
  );
  if (!match) return null;

  const start = match.index + match[0].lastIndexOf('/');
  const query = prefix.slice(start + 1).normalize('NFC');
  let end = position;
  while (end < value.length && tokenCharacters.test(value[end]!)) end += 1;

  return { start, end, query };
}

export function insertQuickReplySlash(value: string, caret: number) {
  const existing = detectSlashToken(value, caret);
  if (existing) return { value, token: existing, inserted: false };

  const position = Math.max(0, Math.min(caret, value.length));
  return {
    value: `${value.slice(0, position)}/${value.slice(position)}`,
    token: { start: position, end: position + 1, query: '' },
    inserted: true,
  };
}

export function resolveQuickReply(
  body: string,
  context: QuickReplyContext,
): QuickReplyResolution {
  return renderTemplate(body, {
    name: context.contactName,
    model: context.model,
    store_name: context.storeName,
    time: context.time,
  });
}

export function collapseQuickReplySpaces(value: string) {
  return value.replace(/ {2,}/g, ' ');
}

export function unknownQuickReplyVariables(body: string) {
  const known = new Set(['name', 'model', 'store_name', 'time']);
  return [
    ...new Set(
      Array.from(
        body.matchAll(/\{([^{}]+)\}/g),
        (match) => match[1] ?? '',
      ).filter((variable) => !known.has(variable)),
    ),
  ];
}

export function normalizeQuickReplyShortcut(value: string) {
  return value
    .trim()
    .replace(/^\/+/u, '')
    .normalize('NFC')
    .toLocaleLowerCase('pt-BR');
}

export function isValidQuickReplyShortcut(value: string) {
  return shortcutPattern.test(normalizeQuickReplyShortcut(value));
}

export function quickReplyPopoverReducer(
  state: QuickReplyPopoverState,
  action: QuickReplyPopoverAction,
): QuickReplyPopoverState {
  if (action.type === 'open') {
    return { open: true, highlightedIndex: 0 };
  }
  if (action.type === 'close') {
    return { open: false, highlightedIndex: 0 };
  }
  if (!state.open || action.count <= 0) return state;

  return {
    open: true,
    highlightedIndex:
      (state.highlightedIndex + action.delta + action.count) % action.count,
  };
}
