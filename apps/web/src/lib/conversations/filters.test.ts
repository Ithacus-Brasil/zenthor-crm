import { describe, expect, it } from 'vitest';
import { buildConversationPageArgs, parseConversationFilters } from './filters';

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
    ).toEqual({ f: 'all' });
  });

  it('uses the first value of array-backed search parameters', () => {
    expect(
      parseConversationFilters({
        q: ['Ana', 'Bruno'],
        f: ['mine', 'ai'],
        responsavel: [uuid, 'eu'],
      }),
    ).toEqual({ f: 'mine', q: 'Ana', responsavel: uuid });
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
});
