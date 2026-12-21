import { computeCostUsd, PRICE_TABLE_VERSION } from './pricing.js';
import type { AiGuardState, AiPurpose } from './guard.js';
import { aiMayAct } from './guard.js';
import type {
  ChatRequest,
  ChatResult,
  LlmProvider,
  TokenUsage,
  TranscriptionRequest,
  TranscriptionResult,
} from './provider.js';

export type CallContext = {
  purpose: AiPurpose;
  mode: 'live' | 'test';
  conversationId: string | null;
  aiTurnId: string | null;
  userId: string | null;
  loadGuardState: () => Promise<AiGuardState | null>;
};

export type UsageEvent = {
  purpose: AiPurpose;
  mode: 'live' | 'test';
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  audioSeconds: number | null;
  costUsd: number | null;
  priceVersion: string;
  conversationId: string | null;
  aiTurnId: string | null;
  userId: string | null;
  latencyMs: number;
  error: string | null;
};

export interface UsageRecorder {
  record(event: UsageEvent): Promise<void>;
}

export class AiNotAllowedError extends Error {
  constructor(
    public readonly reason:
      | 'ai_disabled'
      | 'ai_paused'
      | 'human_assigned'
      | 'other_inbox'
      | 'opted_out'
      | 'demo_contact'
      | 'disqualified_stage',
  ) {
    super(`AI call not allowed: ${reason}`);
    this.name = 'AiNotAllowedError';
  }
}

export class GuardedLlm {
  constructor(
    private readonly provider: LlmProvider,
    private readonly recorder: UsageRecorder,
    private readonly clock: () => number = Date.now,
  ) {}

  async chat(ctx: CallContext, req: ChatRequest): Promise<ChatResult> {
    await this.assertAllowed(ctx);
    const startedAt = this.clock();
    let result: ChatResult;
    try {
      result = await this.provider.chat(req);
    } catch (error) {
      await this.recordFailure(ctx, req.model, startedAt, error);
      throw error;
    }
    await this.recordSuccess(
      ctx,
      result.model,
      result.usage,
      result.latencyMs,
      null,
    );
    return result;
  }

  async transcribe(
    ctx: CallContext,
    req: TranscriptionRequest,
  ): Promise<TranscriptionResult> {
    await this.assertAllowed(ctx);
    const startedAt = this.clock();
    let result: TranscriptionResult;
    try {
      result = await this.provider.transcribe(req);
    } catch (error) {
      await this.recordFailure(ctx, req.model, startedAt, error);
      throw error;
    }
    await this.recordSuccess(
      ctx,
      result.model,
      null,
      result.latencyMs,
      result.durationSeconds,
    );
    return result;
  }

  private async assertAllowed(ctx: CallContext): Promise<void> {
    const state = await ctx.loadGuardState();
    const decision = aiMayAct(ctx.purpose, state);
    if (!decision.allowed) {
      throw new AiNotAllowedError(decision.reason);
    }
  }

  private async recordSuccess(
    ctx: CallContext,
    model: string,
    tokens: TokenUsage | null,
    latencyMs: number,
    audioSeconds: number | null,
  ): Promise<void> {
    await this.recorder.record({
      purpose: ctx.purpose,
      mode: ctx.mode,
      model,
      inputTokens: tokens?.inputTokens ?? 0,
      cachedInputTokens: tokens?.cachedInputTokens ?? 0,
      outputTokens: tokens?.outputTokens ?? 0,
      audioSeconds,
      costUsd: computeCostUsd(model, {
        ...(tokens ? { tokens } : {}),
        audioSeconds,
      }),
      priceVersion: PRICE_TABLE_VERSION,
      conversationId: ctx.conversationId,
      aiTurnId: ctx.aiTurnId,
      userId: ctx.userId,
      latencyMs,
      error: null,
    });
  }

  private async recordFailure(
    ctx: CallContext,
    model: string,
    startedAt: number,
    error: unknown,
  ): Promise<void> {
    await this.recorder.record({
      purpose: ctx.purpose,
      mode: ctx.mode,
      model,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      audioSeconds: null,
      costUsd: null,
      priceVersion: PRICE_TABLE_VERSION,
      conversationId: ctx.conversationId,
      aiTurnId: ctx.aiTurnId,
      userId: ctx.userId,
      latencyMs: Math.max(0, this.clock() - startedAt),
      error: error instanceof Error ? error.name : 'provider_error',
    });
  }
}
