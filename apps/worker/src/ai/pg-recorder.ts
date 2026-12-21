import type { Pool } from 'pg';
import type { TurnResult, UsageEvent, UsageRecorder } from '@zenthor/ai';

export type RecordedTurn = TurnResult & {
  conversationId: string | null;
  testSessionId: string | null;
  mode: 'live' | 'test';
  id?: string;
};

export class PgUsageRecorder implements UsageRecorder {
  constructor(private readonly pool: Pool) {}

  async record(event: UsageEvent): Promise<void> {
    await this.pool.query(
      `insert into public.ai_usage_events (
         purpose,
         mode,
         model,
         input_tokens,
         cached_input_tokens,
         output_tokens,
         audio_seconds,
         cost_usd,
         price_version,
         conversation_id,
         ai_turn_id,
         user_id,
         latency_ms,
         error
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
       )`,
      [
        event.purpose,
        event.mode,
        event.model,
        event.inputTokens,
        event.cachedInputTokens,
        event.outputTokens,
        event.audioSeconds,
        event.costUsd,
        event.priceVersion,
        event.conversationId,
        event.aiTurnId,
        event.userId,
        event.latencyMs,
        event.error,
      ],
    );
  }
}

export class PgTurnRecorder {
  constructor(private readonly pool: Pool) {}

  async record(turn: RecordedTurn): Promise<string> {
    const initialSystemMessage = turn.inputMessages[0];
    const systemPrompt =
      initialSystemMessage?.role === 'system' &&
      typeof initialSystemMessage.content === 'string'
        ? initialSystemMessage.content
        : turn.systemPrompt;
    const columns = [
      ...(turn.id === undefined ? [] : ['id']),
      'conversation_id',
      'test_session_id',
      'mode',
      'input',
      'output',
      'tool_calls',
      'handoff',
      'model',
      'prompt_tokens',
      'cached_prompt_tokens',
      'completion_tokens',
      'latency_ms',
      'rounds',
      'error',
    ];
    const values = [
      ...(turn.id === undefined ? [] : [turn.id]),
      turn.conversationId,
      turn.testSessionId,
      turn.mode,
      {
        systemPrompt,
        messages: turn.inputMessages,
      },
      {
        messages: turn.messages,
        plan: turn.plan,
        agentVersion: turn.agentVersion,
        dropped: turn.dropped,
        slots: turn.slots,
        violations: turn.violations,
      },
      JSON.stringify(turn.toolCalls),
      turn.handoff,
      turn.model,
      turn.usage.inputTokens,
      turn.usage.cachedInputTokens,
      turn.usage.outputTokens,
      turn.latencyMs,
      turn.rounds,
      turn.error,
    ];
    const placeholders = values.map((_, index) => `$${index + 1}`);
    const result = await this.pool.query<{ id: string }>(
      `insert into public.ai_turns (${columns.join(', ')})
       values (${placeholders.join(', ')})
       returning id`,
      values,
    );

    const id = result.rows[0]?.id;
    if (!id) throw new Error('AI turn insert did not return an id.');
    return id;
  }
}
