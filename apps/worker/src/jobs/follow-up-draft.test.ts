import type { AgentConfig, LlmProvider } from '@zenthor/ai';
import { ScriptedLlmProvider } from '@zenthor/ai';
import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseConfig } from '../config.js';
import type { AgentInputs, ConversationInputs } from '../ai/agent-data.js';
import { createFollowUpDraftHandler } from './follow-up-draft.js';

const mocks = vi.hoisted(() => ({
  loadAgentInputs: vi.fn(),
  loadConversationInputs: vi.fn(),
}));

vi.mock('../ai/agent-data.js', () => ({
  loadAgentInputs: mocks.loadAgentInputs,
  loadConversationInputs: mocks.loadConversationInputs,
}));

type TaskFixture = {
  id: string;
  contact_id: string;
  title: string;
  dedupe_key: string | null;
  cadence_total_steps: number | null;
  suggested_message: string;
  is_demo: boolean;
  anonymized_at: Date | string | null;
  opt_out: boolean;
  seller_full_name: string | null;
  ai_written: boolean;
  template: string;
  conversation_id: string | null;
  stage_system_kind: string | null;
};

const task: TaskFixture = {
  id: '00000000-0000-0000-0000-000000008601',
  contact_id: '00000000-0000-0000-0000-000000008611',
  title: 'Follow-up 1 de 3',
  dedupe_key: 'cadence:00000000-0000-0000-0000-000000008621:1',
  cadence_total_steps: 3,
  suggested_message: 'Oi, {name}!',
  is_demo: false,
  anonymized_at: null,
  opt_out: false,
  seller_full_name: 'Pessoa Teste',
  ai_written: true,
  template: 'Oi, {name}!',
  conversation_id: '00000000-0000-0000-0000-000000008631',
  stage_system_kind: 'negotiating',
};

const conversationInputs = {
  channelId: '00000000-0000-0000-0000-000000008641',
  contactId: task.contact_id,
  contact: {
    status: 'lead',
    name: 'Contato de teste',
    nameFromProfile: false,
    city: 'Cidade de teste',
    modelInterest: {
      productId: '00000000-0000-0000-0000-000000008651',
      label: 'Modelo de teste',
    },
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  },
  history: [
    {
      messageId: '00000000-0000-0000-0000-000000008661',
      direction: 'in',
      senderKind: 'contact',
      type: 'text',
      body: 'Gostei do modelo de teste.',
      caption: null,
      transcript: null,
      imageUrl: null,
      createdAt: '2030-01-01T15:00:00.000Z',
    },
  ],
  previousTurns: [],
} satisfies ConversationInputs;

const agentInputs = {
  config: {
    store: { name: 'Loja de teste' },
  } as unknown as AgentConfig,
  inventory: [],
  photoCounts: new Map(),
} satisfies AgentInputs;

const job = {
  id: 'job-test',
  type: 'ai.follow_up_draft',
  payload: { taskId: task.id },
  attempts: 1,
  max_attempts: 5,
};

const guardRow = {
  enabled: true,
  ai_paused: true,
  inbox: 'other',
  assignee_kind: 'user',
  opt_out: false,
  is_demo: false,
  anonymized_at: null,
  contact_disqualified: false,
};

function providerWithText(text: string): LlmProvider {
  return new ScriptedLlmProvider([
    {
      content: JSON.stringify({ text }),
      toolCalls: [],
      usage: { inputTokens: 15, cachedInputTokens: 0, outputTokens: 5 },
      model: 'gpt-4.1-mini',
      latencyMs: 1,
    },
  ]);
}

function setup({
  taskRow = task,
  guard = guardRow,
  provider = providerWithText('Posso ajudar com alguma dúvida?'),
  updateRowCount = 1,
  config = parseConfig({
    DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    OPENAI_API_KEY: 'test-key',
  }),
}: {
  taskRow?: TaskFixture | null;
  guard?: typeof guardRow | null;
  provider?: LlmProvider;
  updateRowCount?: number;
  config?: ReturnType<typeof parseConfig>;
} = {}) {
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    void values;
    if (sql.includes('from public.tasks as task')) {
      return { rows: taskRow ? [taskRow] : [], rowCount: taskRow ? 1 : 0 };
    }
    if (sql.includes('cross join public.ai_settings as settings')) {
      return { rows: guard ? [guard] : [], rowCount: guard ? 1 : 0 };
    }
    if (sql.includes('insert into public.ai_usage_events')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('update public.tasks')) {
      return { rows: [], rowCount: updateRowCount };
    }
    throw new Error(`Unexpected SQL in follow-up test: ${sql}`);
  });
  const pool = { query } as unknown as Pool;
  const warn = vi.fn();
  const logger = {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn,
  } as unknown as Logger;
  const createProvider = vi.fn(() => provider);
  const handler = createFollowUpDraftHandler({
    createProvider,
    now: () => new Date('2030-01-02T15:00:00.000Z'),
  });
  mocks.loadAgentInputs.mockResolvedValue(agentInputs);
  mocks.loadConversationInputs.mockResolvedValue(conversationInputs);

  return {
    handler,
    context: { logger, pool, provider: null, config },
    createProvider,
    logger,
    warn,
    poolQuery: query,
    provider,
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('ai.follow_up_draft job handler', () => {
  it('writes a draft only to an open task that still has the template', async () => {
    const state = setup();

    await state.handler(job, state.context);

    const update = state.poolQuery.mock.calls.find(([sql]) =>
      sql.includes('update public.tasks'),
    );
    expect(update?.[0]).toContain("status = 'open'::public.task_status");
    expect(update?.[0]).toContain('suggested_message = $3');
    expect(update?.[1]).toEqual([
      'Posso ajudar com alguma dúvida?',
      task.id,
      task.template,
    ]);
    const usage = state.poolQuery.mock.calls.find(([sql]) =>
      sql.includes('insert into public.ai_usage_events'),
    );
    expect(usage?.[1]?.[0]).toBe('follow_up');
  });

  it('preserves a seller edit made after generation', async () => {
    const state = setup({ updateRowCount: 0 });

    await state.handler(job, state.context);

    expect(
      state.poolQuery.mock.calls.some(([sql]) =>
        sql.includes('update public.tasks'),
      ),
    ).toBe(true);
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'task_changed_before_update' },
      'AI follow-up draft skipped',
    );
  });

  it.each([
    ['opted-out', { opt_out: true }, 'opted_out'],
    ['demo', { is_demo: true }, 'demo_contact'],
    [
      'anonymized',
      { anonymized_at: '2030-01-01T00:00:00.000Z' },
      'anonymized_contact',
    ],
  ])('skips %s contacts', async (_label, changes, reason) => {
    const state = setup({
      taskRow: { ...task, ...changes },
    });

    await state.handler(job, state.context);

    expect((state.provider as ScriptedLlmProvider).requests).toEqual([]);
    expect(mocks.loadAgentInputs).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(
      { reason },
      'AI follow-up draft skipped',
    );
  });

  it('skips drafts for disqualified contacts', async () => {
    const state = setup({
      taskRow: { ...task, stage_system_kind: 'disqualified' },
    });

    await state.handler(job, state.context);

    expect((state.provider as ScriptedLlmProvider).requests).toEqual([]);
    expect(mocks.loadAgentInputs).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'disqualified_stage' },
      'AI follow-up draft skipped',
    );
  });

  it('blocks drafts when the live guard reports a disqualified contact', async () => {
    const state = setup({
      guard: { ...guardRow, contact_disqualified: true },
    });

    await state.handler(job, state.context);

    expect((state.provider as ScriptedLlmProvider).requests).toEqual([]);
    expect(mocks.loadAgentInputs).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'disqualified_stage' },
      'AI follow-up draft skipped',
    );
  });

  it('skips when OPENAI_API_KEY is missing', async () => {
    const state = setup({
      config: parseConfig({
        DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      }),
    });

    await state.handler(job, state.context);

    expect(state.createProvider).not.toHaveBeenCalled();
    expect(state.poolQuery).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'missing_api_key' },
      'AI follow-up draft skipped',
    );
  });

  it('keeps the template and logs only a reason when the provider fails', async () => {
    const provider = new ScriptedLlmProvider([
      new Error('provider response must not be logged'),
    ]);
    const state = setup({ provider });

    await state.handler(job, state.context);

    expect(
      state.poolQuery.mock.calls.some(([sql]) =>
        sql.includes('update public.tasks'),
      ),
    ).toBe(false);
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'provider_error' },
      'AI follow-up draft skipped',
    );
    expect(JSON.stringify(state.warn.mock.calls)).not.toContain(
      'provider response must not be logged',
    );
  });

  it('keeps the template when the generated response fails post-checks', async () => {
    const state = setup({ provider: providerWithText('# message') });

    await state.handler(job, state.context);

    expect(
      state.poolQuery.mock.calls.some(([sql]) =>
        sql.includes('update public.tasks'),
      ),
    ).toBe(false);
    expect(state.warn).toHaveBeenCalledWith(
      { reason: 'markdown_output' },
      'AI follow-up draft skipped',
    );
  });
});
