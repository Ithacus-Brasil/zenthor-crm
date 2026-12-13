import type { Database, Tables } from '@zenthor/db';
import type { SupabaseClient } from '@supabase/supabase-js';
import { zonedDayKey, zonedLocalTimeToDate } from '@zenthor/core';
import { ptBR } from '@/lib/i18n/pt-BR';

export type AiLogFilter = 'todos' | 'ao-vivo' | 'teste';

export type AiLogCursor = {
  createdAt: string;
  id: string;
};

type TurnWithContact = Tables<'ai_turns'> & {
  conversations: { contact: { name: string | null } | null } | null;
};

export type AiLogRow = {
  id: string;
  createdAt: string;
  mode: 'live' | 'test';
  conversationId: string | null;
  contactName: string | null;
  customerSaid: string;
  aiReplied: string;
  tools: string[];
  handoffReason: string | null;
  costUsd: number | null;
  error: string | null;
  systemPrompt: string;
  history: unknown[];
  messages: string[];
  notes: string[];
  dropped: unknown[];
  toolCalls: unknown[];
  handoff: unknown;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  latencyMs: number | null;
  rounds: number;
};

export type AiLogSummary = {
  responseCount: number;
  testCount: number;
  costUsd: number;
  unpricedCalls: number;
};

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function contentText(message: unknown): string | null {
  const item = record(message);
  return item.role === 'user' && typeof item.content === 'string'
    ? item.content
    : null;
}

export function mapAiLogRows(
  turns: TurnWithContact[],
  usage: Pick<Tables<'ai_usage_events'>, 'ai_turn_id' | 'cost_usd'>[],
): AiLogRow[] {
  const costs = new Map<string, number>();
  for (const event of usage) {
    if (event.ai_turn_id === null) continue;
    costs.set(
      event.ai_turn_id,
      (costs.get(event.ai_turn_id) ?? 0) + (event.cost_usd ?? 0),
    );
  }

  return turns.map((turn) => {
    const input = record(turn.input);
    const output = record(turn.output);
    const history = Array.isArray(input.messages)
      ? input.messages.filter((message) => record(message).role !== 'system')
      : [];
    const messages = stringArray(output.messages);
    const lastCustomerMessage = history
      .map(contentText)
      .filter((text): text is string => text !== null)
      .at(-1);
    const rawToolCalls = Array.isArray(turn.tool_calls) ? turn.tool_calls : [];
    const toolNames = [
      ...new Set(
        rawToolCalls
          .map((call) => record(call).name)
          .filter((name): name is string => typeof name === 'string'),
      ),
    ];
    const handoff = turn.handoff;
    const handoffReason =
      handoff && typeof record(handoff).reason === 'string'
        ? (record(handoff).reason as string)
        : null;
    const firstMessage = messages[0];
    const moreMessages = messages.length > 1 ? ` +${messages.length - 1}` : '';

    return {
      id: turn.id,
      createdAt: turn.created_at,
      mode: turn.mode,
      conversationId: turn.conversation_id,
      contactName: turn.conversations?.contact?.name ?? null,
      customerSaid: lastCustomerMessage
        ? truncate(lastCustomerMessage, 80)
        : ptBR.aiSettings.testChat.logs.noValue,
      aiReplied: firstMessage
        ? `${truncate(firstMessage, 80)}${moreMessages}`
        : ptBR.aiSettings.testChat.logs.noValue,
      tools: toolNames,
      handoffReason,
      costUsd: costs.has(turn.id) ? (costs.get(turn.id) ?? 0) : null,
      error: turn.error,
      systemPrompt:
        typeof input.systemPrompt === 'string' ? input.systemPrompt : '',
      history,
      messages,
      notes: stringArray(output.notes),
      dropped: Array.isArray(output.dropped) ? output.dropped : [],
      toolCalls: rawToolCalls,
      handoff,
      inputTokens: turn.prompt_tokens,
      cachedInputTokens: turn.cached_prompt_tokens,
      outputTokens: turn.completion_tokens,
      latencyMs: turn.latency_ms,
      rounds: turn.rounds,
    };
  });
}

function monthStart(now: Date): string {
  const dayKey = `${zonedDayKey(now).slice(0, 7)}-01`;
  return zonedLocalTimeToDate(
    dayKey,
    '00:00' as `${number}${number}:${number}${number}`,
  ).toISOString();
}

export async function loadAiLogSummary(
  supabase: SupabaseClient<Database>,
  now = new Date(),
): Promise<AiLogSummary> {
  const since = monthStart(now);
  const [turnsResult, usageResult] = await Promise.all([
    supabase.from('ai_turns').select('mode').gte('created_at', since),
    supabase
      .from('ai_usage_events')
      .select('cost_usd')
      .gte('created_at', since),
  ]);

  if (turnsResult.error || usageResult.error) {
    throw new Error('Could not load AI log summary.');
  }

  const turns = turnsResult.data ?? [];
  const usage = usageResult.data ?? [];
  return {
    responseCount: turns.filter(({ mode }) => mode === 'live').length,
    testCount: turns.filter(({ mode }) => mode === 'test').length,
    costUsd: usage.reduce((sum, { cost_usd }) => sum + (cost_usd ?? 0), 0),
    unpricedCalls: usage.filter(({ cost_usd }) => cost_usd === null).length,
  };
}

export async function loadAiLogsPage(
  supabase: SupabaseClient<Database>,
  filter: AiLogFilter,
  cursor: AiLogCursor | null = null,
): Promise<{ rows: AiLogRow[]; nextCursor: AiLogCursor | null }> {
  let query = supabase
    .from('ai_turns')
    .select(
      'id, created_at, mode, conversation_id, input, output, tool_calls, handoff, model, prompt_tokens, cached_prompt_tokens, completion_tokens, latency_ms, rounds, error, conversations(contact:contacts(name))',
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(50);

  if (filter === 'ao-vivo') query = query.eq('mode', 'live');
  if (filter === 'teste') query = query.eq('mode', 'test');
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
    );
  }

  const { data, error } = await query;
  if (error) throw new Error('Could not load AI logs.');

  const turns = (data ?? []) as unknown as TurnWithContact[];
  const ids = turns.map(({ id }) => id);
  let usage: Pick<Tables<'ai_usage_events'>, 'ai_turn_id' | 'cost_usd'>[] = [];

  if (ids.length > 0) {
    const usageResult = await supabase
      .from('ai_usage_events')
      .select('ai_turn_id, cost_usd')
      .in('ai_turn_id', ids);
    if (usageResult.error) throw new Error('Could not load AI usage costs.');
    usage = usageResult.data;
  }

  const rows = mapAiLogRows(turns, usage);
  const last = rows.at(-1);
  return {
    rows,
    nextCursor:
      rows.length === 50 && last
        ? { createdAt: last.createdAt, id: last.id }
        : null,
  };
}
