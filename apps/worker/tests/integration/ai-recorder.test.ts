import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import type { TurnResult, UsageEvent } from '@zenthor/ai';
import { PgTurnRecorder, PgUsageRecorder } from '../../src/ai/pg-recorder.js';

const testPrefix = `ai-recorder-${randomUUID()}`;
const model = `${testPrefix}-model`;
const linkingModel = `${testPrefix}-linking-model`;
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
});

const usageEvent: UsageEvent = {
  purpose: 'test_reply',
  mode: 'test',
  model,
  inputTokens: 100,
  cachedInputTokens: 40,
  outputTokens: 50,
  audioSeconds: null,
  costUsd: 0.000108,
  priceVersion: '2026-12-13',
  conversationId: null,
  aiTurnId: null,
  userId: null,
  latencyMs: 12,
  error: null,
};

const turn: TurnResult = {
  messages: ['Olá.'],
  notes: [],
  plan: null,
  agentVersion: 'v1',
  toolCalls: [
    {
      name: 'get_inventory',
      arguments: { model: null },
      result: [{ label: 'ZTX Pro' }],
    },
  ],
  handoff: null,
  qualificationComplete: false,
  handoffClosingMessageIndex: null,
  dropped: [],
  slots: null,
  contact: {
    status: 'lead',
    name: null,
    nameFromProfile: false,
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  },
  violations: [],
  usage: {
    inputTokens: 100,
    cachedInputTokens: 40,
    outputTokens: 50,
  },
  model,
  latencyMs: 25,
  rounds: 2,
  error: null,
  systemPrompt: 'Você atende pelo WhatsApp.',
  inputMessages: [
    { role: 'system', content: 'Você atende pelo WhatsApp.' },
    { role: 'user', content: 'Oi.' },
  ],
};

beforeAll(async () => {
  await pool.query('select 1');
});

afterAll(async () => {
  try {
    await pool.query('delete from public.ai_usage_events where model like $1', [
      `${testPrefix}%`,
    ]);
    await pool.query('delete from public.ai_turns where model like $1', [
      `${testPrefix}%`,
    ]);
  } finally {
    await pool.end();
  }
});

describe('AI PostgreSQL recorders', () => {
  it('records provider usage with parameterized values', async () => {
    await new PgUsageRecorder(pool).record(usageEvent);

    const result = await pool.query(
      `select
         purpose::text,
         mode::text,
         model,
         input_tokens,
         cached_input_tokens,
         output_tokens,
         cost_usd::text,
         price_version,
         latency_ms,
         error
       from public.ai_usage_events
       where model = $1`,
      [model],
    );

    expect(result.rows).toEqual([
      {
        purpose: 'test_reply',
        mode: 'test',
        model,
        input_tokens: 100,
        cached_input_tokens: 40,
        output_tokens: 50,
        cost_usd: '0.000108',
        price_version: '2026-12-13',
        latency_ms: 12,
        error: null,
      },
    ]);
  });

  it('records usage before its turn and resolves the soft reference later', async () => {
    const id = randomUUID();
    await new PgUsageRecorder(pool).record({
      ...usageEvent,
      model: linkingModel,
      aiTurnId: id,
    });

    const beforeTurn = await pool.query(
      `select usage.ai_turn_id, turn.id as turn_id
       from public.ai_usage_events as usage
       left join public.ai_turns as turn on turn.id = usage.ai_turn_id
       where usage.model = $1`,
      [linkingModel],
    );
    expect(beforeTurn.rows).toEqual([{ ai_turn_id: id, turn_id: null }]);

    const recordedId = await new PgTurnRecorder(pool).record({
      ...turn,
      id,
      model: linkingModel,
      conversationId: null,
      testSessionId: randomUUID(),
      mode: 'test',
    });
    expect(recordedId).toBe(id);

    const afterTurn = await pool.query(
      `select usage.ai_turn_id, turn.id as turn_id
       from public.ai_usage_events as usage
       join public.ai_turns as turn on turn.id = usage.ai_turn_id
       where usage.model = $1`,
      [linkingModel],
    );
    expect(afterTurn.rows).toEqual([{ ai_turn_id: id, turn_id: id }]);
  });

  it('records a turn snapshot, tool results, usage and returns its id', async () => {
    const recorder = new PgTurnRecorder(pool);
    const id = await recorder.record({
      ...turn,
      conversationId: null,
      testSessionId: randomUUID(),
      mode: 'test',
    });

    const result = await pool.query(
      `select
         mode::text,
         test_session_id,
         input,
         output,
         tool_calls,
         handoff,
         model,
         prompt_tokens,
         cached_prompt_tokens,
         completion_tokens,
         latency_ms,
         rounds,
         error
       from public.ai_turns
       where id = $1`,
      [id],
    );

    expect(result.rows[0]).toMatchObject({
      mode: 'test',
      input: {
        systemPrompt: turn.systemPrompt,
        messages: turn.inputMessages,
      },
      output: {
        messages: turn.messages,
        plan: null,
        agentVersion: 'v1',
        dropped: turn.dropped,
        slots: turn.slots,
        violations: turn.violations,
      },
      tool_calls: turn.toolCalls,
      handoff: null,
      model,
      prompt_tokens: 100,
      cached_prompt_tokens: 40,
      completion_tokens: 50,
      latency_ms: 25,
      rounds: 2,
      error: null,
    });
    expect(result.rows[0]?.test_session_id).toBeTruthy();
  });
});
