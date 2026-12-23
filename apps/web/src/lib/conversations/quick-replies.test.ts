import { describe, expect, it } from 'vitest';
import type { QuickReplyRow } from './quick-replies';
import {
  collapseQuickReplySpaces,
  detectSlashToken,
  filterQuickReplies,
  insertQuickReplySlash,
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcut,
  quickReplyPopoverReducer,
  resolveQuickReply,
  unknownQuickReplyVariables,
} from './quick-replies';

function quickReply(
  id: string,
  shortcut: string,
  title: string,
  position = 0,
  active = true,
): QuickReplyRow {
  return {
    id,
    shortcut,
    title,
    body: '',
    kind: 'quick_reply',
    active,
    position,
  };
}

describe('quick reply resolution', () => {
  it('resolves the contact, model, and store variables', () => {
    expect(
      resolveQuickReply('Olá, {name}! Temos {model} na {store_name}.', {
        contactName: 'Mariana de Souza',
        model: 'ZTX Premium',
        storeName: 'Zenthor EV',
      }),
    ).toMatchObject({
      text: 'Olá, Mariana! Temos ZTX Premium na Zenthor EV.',
      unresolvedVariables: [],
    });
  });

  it('leaves unknown variables literal and marks missing values for preview', () => {
    const resolution = resolveQuickReply(
      'Olá, {name}. {model} {store_name} {custom}',
      {},
    );

    expect(resolution.text).toBe('Olá, .   {custom}');
    expect(resolution.unresolvedVariables).toEqual([
      'name',
      'model',
      'store_name',
    ]);
    expect(resolution.previewSegments).toContainEqual({
      text: '{model}',
      unresolvedVariable: 'model',
    });
    expect(collapseQuickReplySpaces(resolution.text)).toBe('Olá, . {custom}');
  });

  it('resolves task suggestions with the shared variables and missing-value behavior', () => {
    expect(
      resolveQuickReply('Oi, {name}! Separei a {model} para você.', {
        contactName: 'Ana Souza',
        model: 'ZTX Pro',
      }),
    ).toMatchObject({
      text: 'Oi, Ana! Separei a ZTX Pro para você.',
      unresolvedVariables: [],
    });
    expect(
      resolveQuickReply('Oi, {name}! Separei a {model} para você.', {}),
    ).toMatchObject({
      text: 'Oi, ! Separei a  para você.',
      unresolvedVariables: ['name', 'model'],
    });
  });

  it('resolves the shared visit-time variable', () => {
    expect(
      resolveQuickReply('Sua visita é às {time}.', { time: '10h30' }),
    ).toMatchObject({
      text: 'Sua visita é às 10h30.',
      unresolvedVariables: [],
    });
    expect(resolveQuickReply('Sua visita é às {time}.', {})).toMatchObject({
      text: 'Sua visita é às .',
      unresolvedVariables: ['time'],
    });
  });

  it('warns about unknown variables without changing their literal text', () => {
    expect(
      unknownQuickReplyVariables('{name} {time} {custom} {custom} {model}'),
    ).toEqual(['custom']);
  });
});

describe('quick reply slash tokens', () => {
  it('detects a token at the start or after whitespace', () => {
    expect(detectSlashToken('/pre')).toEqual({
      start: 0,
      end: 4,
      query: 'pre',
    });
    expect(detectSlashToken('/preç')).toEqual({
      start: 0,
      end: 5,
      query: 'preç',
    });
    const decomposedShortcut = '/pre\u0063\u0327o';
    expect(detectSlashToken(decomposedShortcut)).toEqual({
      start: 0,
      end: decomposedShortcut.length,
      query: 'preço',
    });
    expect(detectSlashToken('Olá, /pré')).toEqual({
      start: 5,
      end: 9,
      query: 'pré',
    });
    expect(detectSlashToken('Olá, /pre')).toEqual({
      start: 5,
      end: 9,
      query: 'pre',
    });
  });

  it('ignores slashes inside words and URLs and follows the caret', () => {
    expect(detectSlashToken('a/b')).toBeNull();
    expect(detectSlashToken('https://example.com')).toBeNull();
    expect(detectSlashToken('http://', 7)).toBeNull();
    expect(detectSlashToken('Oi /prefix', 7)).toEqual({
      start: 3,
      end: 10,
      query: 'pre',
    });
  });

  it('inserts a slash at the caret only when there is no active token', () => {
    expect(insertQuickReplySlash('Olá', 2)).toEqual({
      value: 'Ol/á',
      token: { start: 2, end: 3, query: '' },
      inserted: true,
    });
    expect(insertQuickReplySlash('Olá /pre', 8)).toEqual({
      value: 'Olá /pre',
      token: { start: 4, end: 8, query: 'pre' },
      inserted: false,
    });
  });
});

describe('quick reply popover reducer', () => {
  it('opens, cycles the highlighted row, and closes', () => {
    const initial = { open: false, highlightedIndex: 0 };
    const opened = quickReplyPopoverReducer(initial, { type: 'open' });
    const down = quickReplyPopoverReducer(opened, {
      type: 'move',
      delta: 1,
      count: 3,
    });
    const wrapped = quickReplyPopoverReducer(
      { ...down, highlightedIndex: 0 },
      { type: 'move', delta: -1, count: 3 },
    );

    expect(opened).toEqual({ open: true, highlightedIndex: 0 });
    expect(down.highlightedIndex).toBe(1);
    expect(wrapped.highlightedIndex).toBe(2);
    expect(quickReplyPopoverReducer(wrapped, { type: 'close' })).toEqual({
      open: false,
      highlightedIndex: 0,
    });
  });
});

describe('quick reply filtering and shortcuts', () => {
  it('matches shortcuts without accents and ranks the raw NFC match first', () => {
    const replies = [
      quickReply('accented', 'preço', 'Preço', 1),
      quickReply('plain', 'preco', 'Preco', 0),
    ];

    expect(filterQuickReplies(replies, 'preco').map(({ id }) => id)).toEqual([
      'plain',
      'accented',
    ]);
    expect(filterQuickReplies(replies, 'preço').map(({ id }) => id)).toEqual([
      'accented',
      'plain',
    ]);
  });

  it('normalizes decomposed accent queries before exact shortcut ranking', () => {
    const replies = [
      quickReply('plain', 'preco', 'Preco', 0),
      quickReply('accented', 'preço', 'Preço', 1),
    ];

    expect(
      filterQuickReplies(replies, 'pre\u0063\u0327o').map(({ id }) => id),
    ).toEqual(['accented', 'plain']);
  });

  it('matches shortcut prefixes and accent-insensitive titles by position', () => {
    const replies = [
      quickReply('title', 'condicoes', 'Preço e condições', 0),
      quickReply('prefix', 'preco', 'Preço', 2),
      quickReply('inactive', 'pre-venda', 'Pré-venda', 1, false),
      quickReply('other-kind', 'pre', 'Follow-up', 3),
    ].map((reply) =>
      reply.id === 'other-kind'
        ? { ...reply, kind: 'follow_up' as const }
        : reply,
    );

    expect(filterQuickReplies(replies, 'pre').map(({ id }) => id)).toEqual([
      'prefix',
      'title',
    ]);
    expect(
      filterQuickReplies(replies, 'condicoes').map(({ id }) => id),
    ).toEqual(['title']);
    expect(
      filterQuickReplies(
        Array.from({ length: 9 }, (_, index) =>
          quickReply(String(index), `pre-${index}`, `Pré ${index}`, index),
        ),
        'pre',
      ),
    ).toHaveLength(8);
  });

  it('ranks exact shortcuts and prefixes before title matches at the limit', () => {
    const titleMatches = Array.from({ length: 10 }, (_, index) =>
      quickReply(
        `title-${index}`,
        `other-${index}`,
        `Resposta VIP ${index}`,
        index,
      ),
    );
    const replies = [
      ...titleMatches,
      quickReply('prefix', 'vip-cliente', 'Atalho', 20),
      quickReply('exact', 'vip', 'Atalho exato', 30),
    ];

    expect(filterQuickReplies(replies, 'vip').map(({ id }) => id)).toEqual([
      'exact',
      'prefix',
      'title-0',
      'title-1',
      'title-2',
      'title-3',
      'title-4',
      'title-5',
    ]);
  });

  it('normalizes shortcut case and validates the allowed format', () => {
    expect(normalizeQuickReplyShortcut('/PRECO')).toBe('preco');
    expect(normalizeQuickReplyShortcut('/PREÇO')).toBe('preço');
    expect(normalizeQuickReplyShortcut('cafe\u0301')).toBe('café');
    expect(isValidQuickReplyShortcut('PreCo')).toBe(true);
    expect(isValidQuickReplyShortcut('preço')).toBe(true);
    expect(isValidQuickReplyShortcut('promoção')).toBe(true);
    expect(isValidQuickReplyShortcut('café-1')).toBe(true);
    expect(isValidQuickReplyShortcut('quick_reply-1')).toBe(true);
    expect(isValidQuickReplyShortcut('pre venda')).toBe(false);
    expect(isValidQuickReplyShortcut('preço!')).toBe(false);
    expect(isValidQuickReplyShortcut('atalho!')).toBe(false);
    expect(isValidQuickReplyShortcut('x'.repeat(33))).toBe(false);
  });
});
