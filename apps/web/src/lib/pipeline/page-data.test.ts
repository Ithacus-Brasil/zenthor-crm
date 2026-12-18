import { describe, expect, it, vi } from 'vitest';
import { loadPipelineData } from './page-data';

const mocks = vi.hoisted(() => ({
  buildContactsQuery: vi.fn(),
}));

vi.mock('@/lib/contacts/query', () => ({
  buildContactsQuery: mocks.buildContactsQuery,
}));

function makeResultQuery(result: { data: unknown; error: null }) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'is', 'gte', 'lte', 'order']) {
    builder[method] = vi.fn(() => builder);
  }
  builder.then = (
    resolve: (value: typeof result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject);
  return builder;
}

describe('loadPipelineData', () => {
  it('loads conversations in parallel batches and merges all 250 cards', async () => {
    const contacts = Array.from({ length: 250 }, (_, index) => ({
      id: `contact-${index + 1}`,
      name: `Contact ${index + 1}`,
      phone_e164: null,
      stage_id: 'open',
      stage_entered_at: '2026-12-19T12:00:00.000Z',
      assignee_kind: 'none' as const,
      assignee_user_id: null,
      source_type: null,
      source_detail_id: null,
      model_interest_id: null,
      lost_reason_id: null,
      lost_at: null,
    }));
    const stages = [
      {
        id: 'open',
        name: 'Open',
        phase: 'sales',
        position: 1,
        system_kind: null,
      },
      {
        id: 'won',
        name: 'Won',
        phase: 'sales',
        position: 2,
        system_kind: 'won',
      },
      {
        id: 'lost',
        name: 'Lost',
        phase: 'sales',
        position: 3,
        system_kind: 'lost',
      },
    ];
    const contactQueries: (string | null)[] = [];
    mocks.buildContactsQuery.mockImplementation(() => {
      const state = { stageId: null as string | null };
      const query: Record<string, unknown> = {};
      for (const method of ['is', 'gte', 'lte']) {
        query[method] = vi.fn(() => query);
      }
      query.eq = vi.fn((column: string, value: string) => {
        if (column === 'stage_id') state.stageId = value;
        return query;
      });
      query.in = vi.fn((column: string, values: string[]) => {
        if (column === 'stage_id') state.stageId = values[0] ?? null;
        return query;
      });
      query.range = vi.fn(async () => {
        contactQueries.push(state.stageId);
        const data = state.stageId === 'open' ? contacts : [];
        return { data, count: data.length, error: null };
      });
      return query;
    });

    const conversationBatches: string[][] = [];
    const tableData: Record<string, unknown> = {
      pipeline_stages: stages,
      products: [],
      lost_reasons: [],
      source_details: [],
      tags: [],
      profiles: [],
    };
    const supabase = {
      from: vi.fn((table: string) => {
        if (table !== 'conversations') {
          return makeResultQuery({ data: tableData[table], error: null });
        }
        let ids: string[] = [];
        const result = { data: [] as unknown[], error: null as null };
        const builder: Record<string, unknown> = {};
        builder.select = vi.fn(() => builder);
        builder.in = vi.fn((_column: string, values: string[]) => {
          ids = values;
          conversationBatches.push(values);
          result.data = contacts
            .filter((contact) => ids.includes(contact.id))
            .map((contact) => ({
              id: `conversation-${contact.id}`,
              contact_id: contact.id,
              inbox: 'sales',
              unread_count: 0,
              last_message_at: null,
              last_message_direction: null,
              ai_paused: false,
            }));
          return builder;
        });
        builder.order = vi.fn(() => builder);
        builder.then = (
          resolve: (value: typeof result) => unknown,
          reject?: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(resolve, reject);
        return builder;
      }),
    };

    const data = await loadPipelineData(
      supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      new Date('2026-12-19T12:00:00.000Z'),
    );

    expect(conversationBatches).toHaveLength(3);
    expect(conversationBatches.map((batch) => batch.length)).toEqual([
      100, 100, 50,
    ]);
    expect(contactQueries).toHaveLength(3);
    expect(data.openCards).toHaveLength(250);
    expect(data.openCards[249]).toMatchObject({
      id: 'contact-250',
      conversation: { id: 'conversation-contact-250' },
    });
  });
});
