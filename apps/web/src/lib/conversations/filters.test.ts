import { describe, expect, it } from 'vitest';
import {
  buildConversationPageArgs,
  matchesConversationInbox,
  parseConversationFilters,
} from './filters';

const uuid = '550e8400-e29b-41d4-a716-446655440000';

describe('parseConversationFilters', () => {
  it('parses the search, focus, and contact filters', () => {
    expect(
      parseConversationFilters(
        new URLSearchParams({
          q: '  autonomia  ',
          f: 'unread',
          etapa: uuid,
          responsavel: 'eu',
          origem: 'nets',
        }),
      ),
    ).toEqual({
      f: 'unread',
      inbox: 'sales',
      q: 'autonomia',
      etapa: uuid,
      responsavel: 'eu',
      origem: 'nets',
    });
  });

  it('accepts the special filter values and ignores invalid values', () => {
    expect(
      parseConversationFilters({
        f: 'ai',
        etapa: 'fora',
        responsavel: 'nenhum',
        origem: 'seeds',
      }),
    ).toEqual({
      f: 'ai',
      inbox: 'sales',
      etapa: 'fora',
      responsavel: 'nenhum',
      origem: 'seeds',
    });
    expect(
      parseConversationFilters({
        f: 'invalid',
        etapa: 'not-a-uuid',
        responsavel: 'admin',
        origem: 'whatsapp',
      }),
    ).toEqual({ f: 'all', inbox: 'sales' });
  });

  it('uses the first value of array-backed search parameters', () => {
    expect(
      parseConversationFilters({
        q: ['Ana', 'Bruno'],
        f: ['mine', 'ai'],
        responsavel: [uuid, 'eu'],
      }),
    ).toEqual({
      f: 'mine',
      inbox: 'sales',
      q: 'Ana',
      responsavel: uuid,
    });
  });

  it('parses the Outros inbox from the URL', () => {
    expect(parseConversationFilters({ inbox: 'other' })).toEqual({
      f: 'all',
      inbox: 'other',
    });
  });
});

describe('buildConversationPageArgs', () => {
  it('builds RLS-scoped search and keyset arguments', () => {
    expect(
      buildConversationPageArgs(
        {
          f: 'mine',
          q: ' ZTX 12.990 ',
          etapa: 'fora',
          responsavel: 'ia',
          origem: 'spears',
        },
        { lastMessageAt: null, id: uuid },
      ),
    ).toEqual({
      p_query: ' ZTX 12.990 ',
      p_phone_digits: '12990',
      p_focus: 'mine',
      p_inbox: 'sales',
      p_stage_none: true,
      p_assignee_mode: 'ai',
      p_source_type: 'spears',
      p_cursor_id: uuid,
      p_limit: 41,
    });
  });

  it('maps a selected user and the default focus', () => {
    expect(
      buildConversationPageArgs({
        f: 'all',
        responsavel: uuid,
      }),
    ).toMatchObject({
      p_focus: 'all',
      p_assignee_mode: 'specific',
      p_assignee_id: uuid,
      p_limit: 41,
    });
  });

  it('passes the selected inbox to the page RPC', () => {
    expect(
      buildConversationPageArgs({ f: 'all', inbox: 'other' }).p_inbox,
    ).toBe('other');
  });
});

describe('matchesConversationInbox', () => {
  it('filters realtime rows to the currently selected inbox', () => {
    expect(matchesConversationInbox('other', 'sales')).toBe(false);
    expect(matchesConversationInbox('other', 'other')).toBe(true);
  });
});
