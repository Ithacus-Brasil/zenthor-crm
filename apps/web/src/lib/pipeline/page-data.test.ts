import { describe, expect, it, vi } from 'vitest';
import { loadPipelineData } from './page-data';

const mocks = vi.hoisted(() => ({
  buildContactsQuery: vi.fn(),
}));

vi.mock('@/lib/contacts/query', () => ({
  buildContactsQuery: mocks.buildContactsQuery,
}));

type QueryCall = { method: string; args: unknown[] };
type QueryResult = {
  data: unknown;
  error: Error | null;
  count?: number | null;
};

function makeResultQuery(result: QueryResult, calls: QueryCall[] = []) {
  const builder: Record<string, unknown> = {};
  for (const method of [
    'select',
    'eq',
    'is',
    'gte',
    'lte',
    'lt',
    'in',
    'order',
    'maybeSingle',
  ]) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    });
  }
  builder.then = (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject);
  return builder;
}

type ContactFixture = {
  id: string;
  name: string | null;
  phone_e164: string | null;
  stage_id: string | null;
  stage_entered_at: string | null;
  assignee_kind: 'user' | 'ai' | 'none';
  assignee_user_id: string | null;
  source_type: null;
  source_detail_id: string | null;
  model_interest_id: string | null;
  is_demo: boolean;
  lost_reason_id: string | null;
  lost_at: string | null;
};

function makeContact(
  id: string,
  stageId = 'open',
  overrides: Partial<ContactFixture> = {},
): ContactFixture {
  return {
    id,
    name: `Contact ${id}`,
    phone_e164: null,
    stage_id: stageId,
    stage_entered_at: null,
    assignee_kind: 'none',
    assignee_user_id: null,
    source_type: null,
    source_detail_id: null,
    model_interest_id: null,
    is_demo: false,
    lost_reason_id: null,
    lost_at: null,
    ...overrides,
  };
}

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

function makePageDataContext(
  options: {
    openRows?: ContactFixture[];
    wonRows?: ContactFixture[];
    lostRows?: ContactFixture[];
    tableResults?: Record<string, QueryResult>;
  } = {},
) {
  const openRows = options.openRows ?? [];
  const wonRows = options.wonRows ?? [];
  const lostRows = options.lostRows ?? [];
  const contacts = [...openRows, ...wonRows, ...lostRows];
  const rowsByStage: Record<string, ContactFixture[]> = {
    open: openRows,
    won: wonRows,
    lost: lostRows,
  };
  mocks.buildContactsQuery.mockImplementation(() => {
    const state = { stageId: null as string | null };
    const query: Record<string, unknown> = {};
    for (const method of ['is', 'gte', 'lte', 'order']) {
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
      const data = rowsByStage[state.stageId ?? ''] ?? [];
      return { data, count: data.length, error: null };
    });
    return query;
  });

  const tableResults: Record<string, QueryResult> = {
    pipeline_stages: { data: stages, error: null },
    products: { data: [], error: null },
    lost_reasons: { data: [], error: null },
    source_details: { data: [], error: null },
    tags: { data: [], error: null },
    profiles: { data: [], error: null },
    monthly_targets: { data: null, error: null },
    app_settings: { data: null, error: null },
    visits: { data: [], error: null, count: 0 },
    tasks: { data: [], error: null },
    sales: { data: [], error: null },
    ...options.tableResults,
  };
  const callsByTable: Record<string, QueryCall[][]> = {};
  const supabase = {
    from: vi.fn((table: string) => {
      const calls: QueryCall[] = [];
      (callsByTable[table] ??= []).push(calls);
      if (table !== 'conversations') {
        return makeResultQuery(
          tableResults[table] ?? { data: [], error: null },
          calls,
        );
      }

      const result: QueryResult = { data: [], error: null };
      const builder = makeResultQuery(result, calls);
      builder.in = vi.fn((_column: string, ids: string[]) => {
        calls.push({ method: 'in', args: ['contact_id', ids] });
        result.data = contacts
          .filter(({ id }) => ids.includes(id))
          .map(({ id }) => ({
            id: `conversation-${id}`,
            contact_id: id,
            inbox: 'sales',
            unread_count: 0,
            last_message_at: null,
            last_message_direction: null,
            ai_paused: false,
          }));
        return builder;
      });
      return builder;
    }),
  };

  return { supabase, callsByTable };
}

describe('loadPipelineData', () => {
  it('loads alert thresholds and falls back safely when settings are missing or fail', async () => {
    const configured = makePageDataContext({
      tableResults: {
        app_settings: {
          data: {
            qualified_alert_minutes: 45,
            unanswered_alert_minutes: 90,
          },
          error: null,
        },
      },
    });
    const configuredData = await loadPipelineData(
      configured.supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      new Date('2026-12-19T12:00:00.000Z'),
    );
    expect(configuredData.timeAlerts).toEqual({
      qualifiedMinutes: 45,
      unansweredMinutes: 90,
    });

    const missing = makePageDataContext();
    const missingData = await loadPipelineData(
      missing.supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      new Date('2026-12-19T12:00:00.000Z'),
    );
    expect(missingData.timeAlerts).toEqual({
      qualifiedMinutes: 30,
      unansweredMinutes: 30,
    });

    const failed = makePageDataContext({
      tableResults: {
        app_settings: {
          data: null,
          error: new Error('Settings load failed'),
        },
      },
    });
    const failedData = await loadPipelineData(
      failed.supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      new Date('2026-12-19T12:00:00.000Z'),
    );
    expect(failedData.timeAlerts).toEqual({
      qualifiedMinutes: 30,
      unansweredMinutes: 30,
    });
  });

  it('loads conversations in parallel batches and merges all 250 cards', async () => {
    const contacts = Array.from({ length: 250 }, (_, index) =>
      makeContact(`contact-${index + 1}`),
    );
    const context = makePageDataContext({ openRows: contacts });
    const data = await loadPipelineData(
      context.supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      new Date('2026-12-19T12:00:00.000Z'),
    );
    const conversationBatches = (context.callsByTable.conversations ?? []).map(
      (calls) => calls.find(({ method }) => method === 'in')?.args[1],
    );
    const visitsBatches = (context.callsByTable.visits ?? [])
      .slice(1)
      .map(
        (calls) =>
          calls.find(
            ({ method, args }) => method === 'in' && args[0] === 'contact_id',
          )?.args[1],
      );
    const taskBatches = (context.callsByTable.tasks ?? []).map(
      (calls) =>
        calls.find(
          ({ method, args }) => method === 'in' && args[0] === 'contact_id',
        )?.args[1],
    );

    expect(conversationBatches).toHaveLength(3);
    expect(
      conversationBatches.map((batch) => (batch as string[]).length),
    ).toEqual([100, 100, 50]);
    expect(visitsBatches.map((batch) => (batch as string[]).length)).toEqual([
      100, 100, 50,
    ]);
    expect(taskBatches.map((batch) => (batch as string[]).length)).toEqual([
      100, 100, 50,
    ]);
    expect(data.openCards).toHaveLength(250);
    expect(data.openCards[249]).toMatchObject({
      id: 'contact-250',
      conversation: { id: 'conversation-contact-250' },
      nextAction: null,
    });
  });

  it.each([
    {
      label: 'Sunday 23:59 in São Paulo',
      now: new Date('2026-12-21T02:59:00.000Z'),
      start: '2026-12-14T03:00:00.000Z',
      end: '2026-12-21T03:00:00.000Z',
    },
    {
      label: 'Monday 00:00 in São Paulo',
      now: new Date('2026-12-21T03:00:00.000Z'),
      start: '2026-12-21T03:00:00.000Z',
      end: '2026-12-28T03:00:00.000Z',
    },
  ])(
    'uses the São Paulo week boundary for $label',
    async ({ now, start, end }) => {
      const context = makePageDataContext({
        tableResults: {
          visits: { data: [], error: null, count: 4 },
        },
      });
      const data = await loadPipelineData(
        context.supabase as never,
        { fase: 'vendas' },
        'admin',
        ['contacts.view_all'],
        now,
      );
      const query = context.callsByTable.visits?.[0] ?? [];

      expect(data.header.visitsThisWeek).toBe(4);
      expect(query.find(({ method }) => method === 'gte')?.args).toEqual([
        'starts_at',
        start,
      ]);
      expect(query.find(({ method }) => method === 'lt')?.args).toEqual([
        'starts_at',
        end,
      ]);
    },
  );

  it('counts only eligible visit statuses and scopes sellers to themselves', async () => {
    const context = makePageDataContext({
      tableResults: {
        visits: { data: [], error: null, count: 3 },
      },
    });
    const data = await loadPipelineData(
      context.supabase as never,
      { fase: 'vendas' },
      'seller-7',
      [],
      new Date('2026-12-20T12:00:00.000Z'),
    );
    const query = context.callsByTable.visits?.[0] ?? [];

    expect(data.header.visitsThisWeek).toBe(3);
    expect(
      query.find(
        ({ method, args }) => method === 'select' && args[1] !== undefined,
      )?.args[1],
    ).toEqual({ count: 'exact', head: true });
    expect(
      query.find(({ method, args }) => method === 'in' && args[0] === 'status')
        ?.args,
    ).toEqual(['status', ['scheduled', 'attended', 'no_show']]);
    expect(
      query.find(
        ({ method, args }) => method === 'eq' && args[0] === 'seller_id',
      )?.args,
    ).toEqual(['seller_id', 'seller-7']);
  });

  it.each([
    {
      responsavel: 'eu',
      column: 'contacts.assignee_user_id',
      value: 'seller-7',
    },
    {
      responsavel: 'nenhum',
      column: 'contacts.assignee_kind',
      value: 'none',
    },
    {
      responsavel: 'ia',
      column: 'contacts.assignee_kind',
      value: 'ai',
    },
    {
      responsavel: '550e8400-e29b-41d4-a716-446655440000',
      column: 'contacts.assignee_user_id',
      value: '550e8400-e29b-41d4-a716-446655440000',
    },
  ])(
    'applies the board assignee filter $responsavel to visits',
    async ({ responsavel, column, value }) => {
      const context = makePageDataContext();
      await loadPipelineData(
        context.supabase as never,
        { fase: 'vendas', responsavel },
        'seller-7',
        ['contacts.view_all'],
        new Date('2026-12-20T12:00:00.000Z'),
      );
      const query = context.callsByTable.visits?.[0] ?? [];

      expect(
        query.find(({ method, args }) => method === 'eq' && args[0] === column)
          ?.args,
      ).toEqual([column, value]);
    },
  );

  it.each([
    { target: null, expected: null },
    { target: { sales_target: 120 }, expected: 120 },
  ])(
    'loads the monthly sales target or null when none exists',
    async ({ target, expected }) => {
      const context = makePageDataContext({
        tableResults: {
          monthly_targets: { data: target, error: null },
        },
      });
      const data = await loadPipelineData(
        context.supabase as never,
        { fase: 'vendas' },
        'admin',
        ['contacts.view_all'],
        new Date('2026-12-20T12:00:00.000Z'),
      );
      const query = context.callsByTable.monthly_targets?.[0] ?? [];

      expect(data.header.salesTarget).toBe(expected);
      expect(
        query.find(({ method, args }) => method === 'eq' && args[0] === 'month')
          ?.args,
      ).toEqual(['month', '2026-12-01']);
    },
  );

  it('selects next actions by overdue and chronological precedence', async () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const openRows = [
      makeContact('overdue'),
      makeContact('visit-first'),
      makeContact('tie'),
      makeContact('no-action', 'open', { is_demo: true }),
    ];
    const context = makePageDataContext({
      openRows,
      wonRows: [makeContact('won-card', 'won')],
      tableResults: {
        visits: {
          data: [
            {
              contact_id: 'overdue',
              starts_at: '2026-12-20T13:00:00.000Z',
            },
            {
              contact_id: 'visit-first',
              starts_at: '2026-12-20T13:00:00.000Z',
            },
            {
              contact_id: 'tie',
              starts_at: '2026-12-20T14:00:00.000Z',
            },
          ],
          error: null,
          count: 3,
        },
        tasks: {
          data: [
            {
              contact_id: 'overdue',
              due_at: '2026-12-19T12:00:00.000Z',
              title: 'Follow-up 1 de 3',
            },
            {
              contact_id: 'overdue',
              due_at: '2026-12-19T13:00:00.000Z',
              title: 'Later overdue task',
            },
            {
              contact_id: 'visit-first',
              due_at: '2026-12-20T14:00:00.000Z',
              title: 'Later task',
            },
            {
              contact_id: 'visit-first',
              due_at: '2026-12-20T15:00:00.000Z',
              title: 'Later task 2',
            },
            {
              contact_id: 'tie',
              due_at: '2026-12-20T14:00:00.000Z',
              title: 'Tie task',
            },
          ],
          error: null,
        },
        sales: {
          data: [
            {
              contact_id: 'won-card',
              sold_at: '2026-12-20T09:00:00.000Z',
              delivery_date: null,
              reverted_at: null,
            },
          ],
          error: null,
        },
      },
    });
    const data = await loadPipelineData(
      context.supabase as never,
      { fase: 'vendas' },
      'admin',
      ['contacts.view_all'],
      now,
    );

    expect(
      Object.fromEntries(
        data.openCards.map(({ id, nextAction }) => [id, nextAction]),
      ),
    ).toEqual({
      overdue: {
        kind: 'task',
        at: '2026-12-19T12:00:00.000Z',
        title: 'Follow-up 1 de 3',
        overdue: true,
      },
      'visit-first': {
        kind: 'visit',
        at: '2026-12-20T13:00:00.000Z',
      },
      tie: {
        kind: 'visit',
        at: '2026-12-20T14:00:00.000Z',
      },
      'no-action': null,
    });
    expect(data.openCards.find(({ id }) => id === 'no-action')?.isDemo).toBe(
      true,
    );
    expect(data.wonCards).toHaveLength(1);
    expect(data.wonCards[0]?.nextAction).toBeNull();
    expect(data.salesThisMonthCount).toBe(1);

    const visitQuery = context.callsByTable.visits?.[1] ?? [];
    const taskQuery = context.callsByTable.tasks?.[0] ?? [];
    expect(
      visitQuery.find(
        ({ method, args }) => method === 'eq' && args[0] === 'status',
      )?.args,
    ).toEqual(['status', 'scheduled']);
    expect(
      visitQuery.find(
        ({ method, args }) => method === 'gte' && args[0] === 'starts_at',
      )?.args,
    ).toEqual(['starts_at', now.toISOString()]);
    expect(
      taskQuery.find(
        ({ method, args }) => method === 'eq' && args[0] === 'status',
      )?.args,
    ).toEqual(['status', 'open']);
    expect(
      visitQuery.find(
        ({ method, args }) => method === 'order' && args[0] === 'starts_at',
      )?.args,
    ).toEqual(['starts_at', { ascending: true }]);
    expect(
      taskQuery.find(
        ({ method, args }) => method === 'order' && args[0] === 'due_at',
      )?.args,
    ).toEqual(['due_at', { ascending: true }]);
  });
});
