import { describe, expect, it, vi } from 'vitest';
import type { Tables } from '@zenthor/db';
import { loadAiLogSummary, mapAiLogRows } from './logs-data';

function makeTurn(id: string, overrides: Partial<Tables<'ai_turns'>> = {}) {
  return {
    id,
    created_at: '2026-12-14T13:00:00.000Z',
    mode: 'test',
    conversation_id: null,
    input: {
      systemPrompt: 'Prompt da loja',
      messages: [
        { role: 'system', content: 'Prompt da loja' },
        { role: 'user', content: 'Mensagem anterior' },
        { role: 'assistant', content: 'Resposta anterior' },
        { role: 'user', content: `Última mensagem de ${id}` },
      ],
    },
    output: {
      messages: [`Resposta para ${id}`, 'Complemento'],
      notes: ['Regra usada'],
      plan: null,
      dropped: [],
    },
    tool_calls: [
      { name: 'get_inventory', arguments: {}, result: [] },
      { name: 'get_inventory', arguments: {}, result: [] },
    ],
    handoff: { reason: 'qualified', qualificationComplete: true },
    model: 'gpt-4.1-mini',
    prompt_tokens: 100,
    cached_prompt_tokens: 20,
    completion_tokens: 30,
    latency_ms: 450,
    rounds: 2,
    error: null,
    test_session_id: '00000000-0000-4000-8000-000000000011',
    ...overrides,
    conversations: { contact: { name: 'Ana' } },
  } as unknown as Parameters<typeof mapAiLogRows>[0][number];
}

describe('mapAiLogRows', () => {
  it('sums usage costs and maps the last customer message', () => {
    const rows = mapAiLogRows(
      [
        makeTurn('turn-1'),
        makeTurn('turn-2', {
          conversation_id: 'conversation-1',
          mode: 'live',
        }),
        makeTurn('turn-3'),
      ],
      [
        { ai_turn_id: 'turn-1', cost_usd: 0.0001 },
        { ai_turn_id: 'turn-1', cost_usd: 0.0002 },
        { ai_turn_id: 'turn-2', cost_usd: null },
      ],
    );

    expect(rows[0]).toMatchObject({
      contactName: 'Ana',
      customerSaid: 'Última mensagem de turn-1',
      aiReplied: 'Resposta para turn-1 +1',
      tools: ['get_inventory'],
      handoffReason: 'qualified',
      systemPrompt: 'Prompt da loja',
      history: [
        { role: 'user', content: 'Mensagem anterior' },
        { role: 'assistant', content: 'Resposta anterior' },
        { role: 'user', content: 'Última mensagem de turn-1' },
      ],
      notes: ['Regra usada'],
      plan: null,
      inputTokens: 100,
      cachedInputTokens: 20,
      outputTokens: 30,
    });
    expect(rows[0]?.costUsd).toBeCloseTo(0.0003, 10);
    expect(rows[1]?.costUsd).toBe(0);
    expect(rows[2]?.costUsd).toBeNull();
  });

  it('parses valid plans and treats missing or invalid plans as absent', () => {
    const plan = {
      customer_wants: 'saber sobre garantia',
      open_customer_questions: [],
      goal_now: 'answer',
      ask_slot: null,
      ask_style: null,
      faq_used: '1',
      why: 'Responder à pergunta com a FAQ.',
    };
    const rows = mapAiLogRows(
      [
        makeTurn('with-plan', {
          output: { messages: [], notes: [], plan },
        }),
        makeTurn('without-plan', {
          output: { messages: [], notes: [] },
        }),
        makeTurn('invalid-plan', {
          output: { messages: [], notes: [], plan: { why: 'inválido' } },
        }),
      ],
      [],
    );

    expect(rows.map(({ plan }) => plan)).toEqual([plan, null, null]);
  });
});

describe('loadAiLogSummary', () => {
  it('uses the monthly summary RPC from the São Paulo month start', async () => {
    const supabase = {
      rpc: vi.fn(async () => ({
        data: [
          {
            live_turns: 1,
            test_turns: 2,
            cost_usd: 0.0006,
            unpriced_calls: 1,
          },
        ],
        error: null,
      })),
    };

    const result = await loadAiLogSummary(
      supabase as never,
      new Date('2026-12-15T15:00:00.000Z'),
    );
    expect(result).toMatchObject({
      responseCount: 1,
      testCount: 2,
      unpricedCalls: 1,
    });
    expect(result.costUsd).toBeCloseTo(0.0006, 10);
    expect(supabase.rpc).toHaveBeenCalledWith('ai_log_summary', {
      p_since: '2026-12-01T03:00:00.000Z',
    });
  });
});
