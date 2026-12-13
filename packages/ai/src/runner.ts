import type {
  ContactSnapshot,
  AgentConfig,
  HistoryMessage,
} from './config-snapshot.js';
import { AiNotAllowedError } from './guarded-llm.js';
import type { CallContext, GuardedLlm } from './guarded-llm.js';
import type { ChatMessage, ChatResult, TokenUsage } from './provider.js';
import {
  AGENT_RESPONSE_SCHEMA,
  executeToolCall,
  TOOL_DEFINITIONS,
} from './tools.js';
import type { AgentEnvironment, HandoffRequest } from './tools.js';
import { buildConversationMessages } from './history.js';
import { buildSystemPrompt } from './prompt.js';
import { postProcess, type PostProcessResult } from './post-process.js';

const MAX_ROUNDS = 5;

export type RecordedToolCall = {
  name: string;
  arguments: unknown;
  result: unknown;
};

export type TurnResult = {
  messages: string[];
  notes: string[];
  toolCalls: RecordedToolCall[];
  handoff: HandoffRequest | null;
  dropped: PostProcessResult['dropped'];
  usage: TokenUsage;
  model: string;
  latencyMs: number;
  rounds: number;
  error: string | null;
  systemPrompt: string;
  inputMessages: ChatMessage[];
};

export type RunAgentTurnInput = {
  llm: GuardedLlm;
  ctx: Omit<CallContext, 'purpose'> & {
    purpose: 'reply' | 'test_reply';
  };
  model: string;
  config: AgentConfig;
  contact: ContactSnapshot;
  history: HistoryMessage[];
  env: AgentEnvironment;
  now: Date;
};

function parseArguments(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function emptyUsage(): TokenUsage {
  return { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
}

function addUsage(target: TokenUsage, source: TokenUsage): void {
  target.inputTokens += source.inputTokens;
  target.cachedInputTokens += source.cachedInputTokens;
  target.outputTokens += source.outputTokens;
}

function responseMessages(
  content: string | null,
): { messages: string[]; notes: string[] } | null {
  if (content === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('messages' in value) ||
    !Array.isArray(value.messages) ||
    !value.messages.every((message) => typeof message === 'string') ||
    !('notes' in value) ||
    !Array.isArray(value.notes) ||
    !value.notes.every((note) => typeof note === 'string')
  ) {
    return null;
  }
  return { messages: value.messages, notes: value.notes };
}

function buildTurnResult(
  messages: string[],
  notes: string[],
  toolCalls: RecordedToolCall[],
  handoff: TurnResult['handoff'],
  rounds: number,
  usage: TokenUsage,
  model: string,
  latencyMs: number,
  error: string | null,
  systemPrompt: string,
  inputMessages: ChatMessage[],
  dropped: PostProcessResult['dropped'],
): TurnResult {
  return {
    messages,
    notes,
    toolCalls,
    handoff,
    dropped,
    usage,
    model,
    latencyMs,
    rounds,
    error,
    systemPrompt,
    inputMessages,
  };
}

export async function runAgentTurn({
  llm,
  ctx,
  model,
  config,
  contact: initialContact,
  history,
  env,
  now,
}: RunAgentTurnInput): Promise<TurnResult> {
  let inventory = await env.getInventory();
  let contact = initialContact;
  let systemPrompt = buildSystemPrompt(config, inventory, contact, now);
  const messages: ChatMessage[] = [
    { role: 'system' as const, content: systemPrompt },
    ...buildConversationMessages(history),
  ];
  const inputMessages = structuredClone(messages);
  const recordedToolCalls: RecordedToolCall[] = [];
  const usage = emptyUsage();
  let handoff: HandoffRequest | null = null;
  let rounds = 0;
  let latencyMs = 0;
  let error: string | null = null;
  let invalidOutputRetried = false;
  let finalMessages: string[] = [];
  let finalNotes: string[] = [];
  const customerTexts = history.flatMap((message) =>
    message.direction === 'in'
      ? [message.body, message.caption, message.transcript].filter(
          (text): text is string => text !== null,
        )
      : [],
  );

  while (rounds < MAX_ROUNDS) {
    rounds += 1;
    const isLastRound = rounds === MAX_ROUNDS;
    let result: ChatResult;
    try {
      result = await llm.chat(ctx, {
        model,
        messages,
        tools: TOOL_DEFINITIONS,
        toolChoice: isLastRound ? 'none' : 'auto',
        responseSchema: {
          name: 'agent_response',
          schema: AGENT_RESPONSE_SCHEMA,
        },
      });
    } catch (caught) {
      if (caught instanceof AiNotAllowedError) throw caught;
      error = 'provider_error';
      break;
    }

    addUsage(usage, result.usage);
    latencyMs += result.latencyMs;

    if (result.toolCalls.length > 0) {
      if (isLastRound) {
        error = 'too_many_rounds';
        break;
      }
      messages.push({
        role: 'assistant',
        content: result.content,
        toolCalls: result.toolCalls,
      });
      for (const toolCall of result.toolCalls) {
        const execution = await executeToolCall(
          toolCall,
          env,
          config,
          inventory,
          customerTexts,
          contact,
        );
        recordedToolCalls.push({
          name: toolCall.name,
          arguments: parseArguments(toolCall.arguments),
          result: execution.result,
        });
        if (execution.handoff) handoff = execution.handoff;
        if (execution.contact) contact = execution.contact;
        if (execution.refreshInventory) {
          inventory = await env.getInventory();
        }
        messages.push({
          role: 'tool',
          toolCallId: toolCall.id,
          content: JSON.stringify(execution.result),
        });
      }
      systemPrompt = buildSystemPrompt(config, inventory, contact, now);
      messages[0] = { role: 'system', content: systemPrompt };
      continue;
    }

    const decoded = responseMessages(result.content);
    if (decoded === null) {
      if (!invalidOutputRetried) {
        if (isLastRound) {
          error = 'invalid_output';
          break;
        }
        invalidOutputRetried = true;
        messages.push({
          role: 'user',
          content: 'Responda apenas no formato JSON pedido.',
        });
        continue;
      }
      error = 'invalid_output';
      break;
    }
    finalMessages = decoded.messages;
    finalNotes = decoded.notes
      .slice(0, 3)
      .map((note) => note.trim().slice(0, 120).trim())
      .filter(Boolean);
    break;
  }

  const processed = postProcess(finalMessages, {
    can_state_prices: config.settings.can_state_prices,
    emojis_enabled: config.settings.emojis_enabled,
    max_message_chars: config.settings.max_message_chars,
  });

  if (processed.mentionsTransfer) {
    if (!handoff) {
      handoff = {
        reason: 'other',
        qualificationComplete:
          contact.name !== null &&
          contact.city !== null &&
          contact.modelInterest !== null,
        source: 'forced_transfer_text',
      };
    }
  } else if (
    processed.priceBlocked &&
    config.settings.handoff_on_price_question
  ) {
    if (!handoff) {
      handoff = {
        reason: 'price_question',
        qualificationComplete:
          contact.name !== null &&
          contact.city !== null &&
          contact.modelInterest !== null,
        source: 'forced_price',
      };
    }
  }

  if (
    !handoff &&
    config.settings.handoff_on_qualified &&
    contact.name !== null &&
    contact.city !== null &&
    contact.modelInterest !== null
  ) {
    handoff = {
      reason: 'qualified',
      qualificationComplete: true,
      source: 'forced_qualified',
    };
  }

  return buildTurnResult(
    processed.messages,
    finalNotes,
    recordedToolCalls,
    handoff,
    rounds,
    usage,
    model,
    latencyMs,
    error,
    systemPrompt,
    inputMessages,
    processed.dropped,
  );
}
