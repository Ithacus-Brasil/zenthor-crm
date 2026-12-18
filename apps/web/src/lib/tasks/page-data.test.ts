import { describe, expect, it, vi } from 'vitest';
import { loadTaskPageData } from './page-data';

vi.mock('@/lib/agenda/page-data', () => ({
  loadAgendaPageData: vi.fn().mockResolvedValue({ visits: [] }),
  loadVisitDialogData: vi.fn().mockResolvedValue({}),
}));

type QueryResult = {
  data: unknown;
  error: null;
};

type QueryBuilder = {
  select: (columns?: string) => QueryBuilder;
  eq: (column: string, value: unknown) => QueryBuilder;
  order: (column: string, options?: unknown) => QueryBuilder;
  in: (column: string, values: unknown[]) => QueryBuilder;
  gt: (column: string, value: unknown) => QueryBuilder;
  maybeSingle: () => Promise<QueryResult>;
  then: (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise<unknown>;
};

function makeQuery(result: QueryResult) {
  const builder = {} as QueryBuilder;
  const chain = vi.fn(() => builder);
  Object.assign(builder, {
    select: vi.fn(chain),
    eq: vi.fn(chain),
    order: vi.fn(chain),
    in: vi.fn(chain),
    gt: vi.fn(chain),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (
      resolve: (value: QueryResult) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return builder;
}

describe('loadTaskPageData cadence steps', () => {
  it('uses run total_steps and the dedupe key to identify the final task', async () => {
    const task = {
      id: 'task-1',
      title: 'Follow-up 1 de 3',
      type: 'whatsapp',
      contact_id: 'contact-1',
      assignee_id: 'seller-1',
      due_at: '2026-12-12T16:00:00.000Z',
      priority: 'high',
      status: 'open',
      suggested_message: 'Oi, {name}!',
      origin: 'cadence',
      completed_at: null,
      cadence_run_id: 'run-1',
      dedupe_key: 'cadence:run-1:1',
      is_demo: true,
    };
    const cadenceRuns = makeQuery({
      data: [{ id: 'run-1', total_steps: 3 }],
      error: null,
    });
    const tableQueries = new Map<string, QueryBuilder>([
      ['tasks', makeQuery({ data: [task], error: null })],
      ['profiles', makeQuery({ data: [], error: null })],
      ['lost_reasons', makeQuery({ data: null, error: null })],
      ['app_settings', makeQuery({ data: { auto_lost_days: 7 }, error: null })],
      [
        'store_settings',
        makeQuery({ data: { store_name: null }, error: null }),
      ],
      [
        'contacts',
        makeQuery({
          data: [
            {
              id: 'contact-1',
              name: 'Mariana Costa',
              phone_e164: null,
              model_interest_id: null,
              stage_id: null,
              stage_entered_at: null,
              assignee_kind: 'user',
              assignee_user_id: 'seller-1',
              opt_out: false,
            },
          ],
          error: null,
        }),
      ],
      ['cadence_runs', cadenceRuns],
      ['conversations', makeQuery({ data: [], error: null })],
      ['visits', makeQuery({ data: [], error: null })],
    ]);
    const supabase = {
      from: vi.fn((table: string) => tableQueries.get(table)),
    };

    const result = await loadTaskPageData(supabase as never, {
      currentUserId: 'seller-1',
      currentUserName: 'Eduardo Ferreira',
      canReassign: false,
      canViewAll: false,
    });

    expect(cadenceRuns.select).toHaveBeenCalledWith('id, total_steps');
    expect(cadenceRuns.in).toHaveBeenCalledWith('id', ['run-1']);
    expect(result.tasks[0]?.isFinalCadenceStep).toBe(false);
    expect(result.tasks[0]?.isDemo).toBe(true);
  });

  it('marks the step matching total_steps as final', async () => {
    const task = {
      id: 'task-3',
      title: 'Follow-up 3 de 3',
      type: 'whatsapp',
      contact_id: 'contact-1',
      assignee_id: 'seller-1',
      due_at: '2026-12-12T16:00:00.000Z',
      priority: 'normal',
      status: 'open',
      suggested_message: 'Oi, {name}!',
      origin: 'cadence',
      completed_at: null,
      cadence_run_id: 'run-1',
      dedupe_key: 'cadence:run-1:3',
    };
    const tableQueries = new Map<string, QueryBuilder>([
      ['tasks', makeQuery({ data: [task], error: null })],
      ['profiles', makeQuery({ data: [], error: null })],
      ['lost_reasons', makeQuery({ data: null, error: null })],
      ['app_settings', makeQuery({ data: { auto_lost_days: 7 }, error: null })],
      [
        'store_settings',
        makeQuery({ data: { store_name: null }, error: null }),
      ],
      [
        'contacts',
        makeQuery({
          data: [
            {
              id: 'contact-1',
              name: 'Mariana Costa',
              phone_e164: null,
              model_interest_id: null,
              stage_id: null,
              stage_entered_at: null,
              assignee_kind: 'user',
              assignee_user_id: 'seller-1',
              opt_out: false,
            },
          ],
          error: null,
        }),
      ],
      [
        'cadence_runs',
        makeQuery({
          data: [{ id: 'run-1', total_steps: 3 }],
          error: null,
        }),
      ],
      ['conversations', makeQuery({ data: [], error: null })],
      ['visits', makeQuery({ data: [], error: null })],
    ]);
    const supabase = {
      from: vi.fn((table: string) => tableQueries.get(table)),
    };

    const result = await loadTaskPageData(supabase as never, {
      currentUserId: 'seller-1',
      currentUserName: 'Eduardo Ferreira',
      canReassign: false,
      canViewAll: false,
    });

    expect(result.tasks[0]?.isFinalCadenceStep).toBe(true);
  });

  it('loads lost dates and the task-linked variant label', async () => {
    const tasks = makeQuery({
      data: [
        {
          id: 'task-restock',
          title: 'ZTX Pro Branca voltou ao estoque',
          type: 'whatsapp',
          contact_id: 'contact-1',
          assignee_id: 'seller-1',
          due_at: '2026-12-14T16:00:00.000Z',
          priority: 'high',
          status: 'open',
          suggested_message: 'Oi, {name}!',
          origin: 'back_in_stock',
          completed_at: null,
          variant_id: 'variant-1',
          cadence_run_id: null,
          dedupe_key: null,
        },
      ],
      error: null,
    });
    const tableQueries = new Map<string, QueryBuilder>([
      ['tasks', tasks],
      ['profiles', makeQuery({ data: [], error: null })],
      ['lost_reasons', makeQuery({ data: null, error: null })],
      ['app_settings', makeQuery({ data: { auto_lost_days: 7 }, error: null })],
      [
        'store_settings',
        makeQuery({ data: { store_name: 'Zenthor EV' }, error: null }),
      ],
      [
        'contacts',
        makeQuery({
          data: [
            {
              id: 'contact-1',
              name: 'Bruna Lopes',
              phone_e164: '+5511999999999',
              model_interest_id: 'product-1',
              stage_id: null,
              stage_entered_at: null,
              lost_at: '2026-11-11T02:30:00.000Z',
              assignee_kind: 'user',
              assignee_user_id: 'seller-1',
              opt_out: false,
            },
          ],
          error: null,
        }),
      ],
      [
        'product_variants',
        makeQuery({
          data: [{ id: 'variant-1', product_id: 'product-1', color: 'Branca' }],
          error: null,
        }),
      ],
      [
        'products',
        makeQuery({
          data: [
            {
              id: 'product-1',
              brand: 'Zenthor',
              model: 'ZTX',
              version: 'Pro',
            },
          ],
          error: null,
        }),
      ],
      ['conversations', makeQuery({ data: [], error: null })],
      ['visits', makeQuery({ data: [], error: null })],
    ]);
    const supabase = {
      from: vi.fn((table: string) => tableQueries.get(table)),
    };

    const result = await loadTaskPageData(supabase as never, {
      currentUserId: 'seller-1',
      currentUserName: 'Eduardo Ferreira',
      canReassign: false,
      canViewAll: false,
      now: new Date('2026-12-14T12:00:00.000Z'),
    });

    expect(result.tasks[0]?.contact?.lostAt).toBe('2026-11-11T02:30:00.000Z');
    expect(result.tasks[0]?.variant).toEqual({
      model: 'ZTX',
      version: 'Pro',
      color: 'Branca',
    });
    expect(result.tasks[0]?.contact?.modelLabel).toBe('ZTX Pro');
  });
});
