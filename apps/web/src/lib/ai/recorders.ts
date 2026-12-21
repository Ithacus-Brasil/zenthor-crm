import 'server-only';

import type { Json } from '@zenthor/db';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@zenthor/db';
import type { TurnResult, UsageEvent, UsageRecorder } from '@zenthor/ai';
import { captureMessage } from '@sentry/nextjs';
import { createAdminClient } from '@/lib/supabase/admin';

export class SupabaseUsageRecorder implements UsageRecorder {
  constructor(
    private readonly admin: SupabaseClient<Database> = createAdminClient(),
  ) {}

  async record(event: UsageEvent): Promise<void> {
    try {
      const { error } = await this.admin.from('ai_usage_events').insert({
        purpose: event.purpose,
        mode: event.mode,
        model: event.model,
        input_tokens: event.inputTokens,
        cached_input_tokens: event.cachedInputTokens,
        output_tokens: event.outputTokens,
        audio_seconds: event.audioSeconds,
        cost_usd: event.costUsd,
        price_version: event.priceVersion,
        conversation_id: event.conversationId,
        ai_turn_id: event.aiTurnId,
        user_id: event.userId,
        latency_ms: event.latencyMs,
        error: event.error,
      });
      if (error) throw error;
    } catch {
      captureMessage('ai_test_usage_recording_failed', { level: 'error' });
    }
  }
}

export type TestTurnRecord = TurnResult & {
  id: string;
  conversationId: null;
  testSessionId: string;
  mode: 'test';
};

export class SupabaseTurnRecorder {
  constructor(
    private readonly admin: SupabaseClient<Database> = createAdminClient(),
  ) {}

  async record(turn: TestTurnRecord): Promise<void> {
    const firstMessage = turn.inputMessages[0];
    const systemPrompt =
      firstMessage?.role === 'system' &&
      typeof firstMessage.content === 'string'
        ? firstMessage.content
        : turn.systemPrompt;
    const { error } = await this.admin.from('ai_turns').insert({
      id: turn.id,
      conversation_id: turn.conversationId,
      test_session_id: turn.testSessionId,
      mode: turn.mode,
      input: {
        systemPrompt,
        messages: turn.inputMessages,
      } as NonNullable<Json>,
      output: {
        messages: turn.messages,
        notes: turn.notes,
        plan: turn.plan,
        agentVersion: turn.agentVersion,
        dropped: turn.dropped,
        slots: turn.slots,
        violations: turn.violations,
      } as NonNullable<Json>,
      tool_calls: turn.toolCalls as unknown as NonNullable<Json>,
      handoff: turn.handoff as Json,
      model: turn.model,
      prompt_tokens: turn.usage.inputTokens,
      cached_prompt_tokens: turn.usage.cachedInputTokens,
      completion_tokens: turn.usage.outputTokens,
      latency_ms: turn.latencyMs,
      rounds: turn.rounds,
      error: turn.error,
    });
    if (error) throw error;
  }
}
