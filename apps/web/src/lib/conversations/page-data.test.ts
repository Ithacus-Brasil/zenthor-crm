import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationListRow } from './query';
import { loadConversationWorkspaceData } from './page-data';

const mocks = vi.hoisted(() => ({
  fetchConversationById: vi.fn(),
  fetchConversationPage: vi.fn(),
  fetchUnreadConversationCount: vi.fn(),
}));

vi.mock('./query', () => ({
  fetchConversationById: mocks.fetchConversationById,
  fetchConversationPage: mocks.fetchConversationPage,
  fetchUnreadConversationCount: mocks.fetchUnreadConversationCount,
}));

type QueryResult = {
  data: unknown;
  error: { message: string } | null;
};

type QueryBuilder = {
  select: (columns?: string) => QueryBuilder;
  eq: (column: string, value: unknown) => QueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => QueryBuilder;
  limit: (count: number) => QueryBuilder;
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
    limit: vi.fn(chain),
    then: (
      resolve: (value: QueryResult) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  });
  return builder;
}

function makeConversation(contactId: string | null) {
  return {
    id: 'c9110000-0000-4000-8000-000000000101',
    contact: contactId ? { id: contactId } : null,
  } as unknown as ConversationListRow;
}

function makeSupabase(tasksResult: QueryResult) {
  const tableResults = new Map<string, QueryBuilder>([
    ['pipeline_stages', makeQuery({ data: [], error: null })],
    ['profiles', makeQuery({ data: [], error: null })],
    ['products', makeQuery({ data: [], error: null })],
    ['product_variants', makeQuery({ data: [], error: null })],
    ['lost_reasons', makeQuery({ data: [], error: null })],
    ['tags', makeQuery({ data: [], error: null })],
    ['tasks', makeQuery(tasksResult)],
  ]);
  return {
    from: vi.fn((table: string) => tableResults.get(table)),
    tableResults,
  };
}

describe('loadConversationWorkspaceData selected open tasks', () => {
  const contactId = 'c9100000-0000-4000-8000-000000000101';

  beforeEach(() => {
    vi.clearAllMocks();
    const conversation = makeConversation(contactId);
    mocks.fetchConversationPage.mockResolvedValue({
      rows: [conversation],
      hasMore: false,
      cursor: null,
    });
    mocks.fetchConversationById.mockResolvedValue(conversation);
    mocks.fetchUnreadConversationCount.mockResolvedValue(0);
  });

  it('loads the selected contact open tasks and marks overdue tasks', async () => {
    const now = Date.now();
    const tasksQuery = makeQuery({
      data: [
        {
          id: 'task-overdue',
          title: 'Ligar para Ana',
          type: 'call',
          due_at: new Date(now - 60_000).toISOString(),
          priority: 'high',
          assignee_id: 'seller-1',
        },
        {
          id: 'task-upcoming',
          title: 'Enviar proposta',
          type: 'whatsapp',
          due_at: new Date(now + 60_000).toISOString(),
          priority: 'normal',
          assignee_id: 'seller-2',
        },
      ],
      error: null,
    });
    const supabase = makeSupabase({ data: [], error: null });
    supabase.tableResults.set('tasks', tasksQuery);

    const result = await loadConversationWorkspaceData(
      supabase as never,
      { f: 'all', inbox: 'sales' },
      'seller-1',
      'c9110000-0000-4000-8000-000000000101',
    );

    expect(result.selectedOpenTasks).toEqual([
      {
        id: 'task-overdue',
        title: 'Ligar para Ana',
        type: 'call',
        dueAt: expect.any(String),
        priority: 'high',
        assigneeId: 'seller-1',
        overdue: true,
      },
      {
        id: 'task-upcoming',
        title: 'Enviar proposta',
        type: 'whatsapp',
        dueAt: expect.any(String),
        priority: 'normal',
        assigneeId: 'seller-2',
        overdue: false,
      },
    ]);
    expect(tasksQuery.select).toHaveBeenCalledWith(
      'id, title, type, due_at, priority, assignee_id',
    );
    expect(tasksQuery.eq).toHaveBeenNthCalledWith(1, 'contact_id', contactId);
    expect(tasksQuery.eq).toHaveBeenNthCalledWith(2, 'status', 'open');
    expect(tasksQuery.order).toHaveBeenCalledWith('due_at', {
      ascending: true,
    });
    expect(tasksQuery.limit).toHaveBeenCalledWith(20);
  });

  it('returns no tasks and logs an optional query error', async () => {
    const error = { message: 'database unavailable' };
    const supabase = makeSupabase({ data: null, error });
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const result = await loadConversationWorkspaceData(
      supabase as never,
      { f: 'all', inbox: 'sales' },
      'seller-1',
      'c9110000-0000-4000-8000-000000000101',
    );

    expect(result.selectedOpenTasks).toEqual([]);
    expect(consoleError).toHaveBeenCalledWith(
      '[conversations] Failed to load selected open tasks:',
      error.message,
    );
    consoleError.mockRestore();
  });

  it('returns no tasks without querying when the selected conversation has no contact', async () => {
    const conversation = makeConversation(null);
    mocks.fetchConversationPage.mockResolvedValue({
      rows: [conversation],
      hasMore: false,
      cursor: null,
    });
    mocks.fetchConversationById.mockResolvedValue(conversation);
    const supabase = makeSupabase({ data: [], error: null });

    const result = await loadConversationWorkspaceData(
      supabase as never,
      { f: 'all', inbox: 'sales' },
      'seller-1',
      'c9110000-0000-4000-8000-000000000101',
    );

    expect(result.selectedOpenTasks).toEqual([]);
    expect(supabase.from).not.toHaveBeenCalledWith('tasks');
  });
});
