import { isWithinOpeningHours } from '@zenthor/core';
import type { Holiday, OpeningHours } from '@zenthor/core';
import type {
  ContactSnapshot,
  AgentConfig,
  HistoryMessage,
  ReplySlots,
} from './config-snapshot.js';
import { AiNotAllowedError } from './guarded-llm.js';
import type { CallContext, GuardedLlm } from './guarded-llm.js';
import type { ChatMessage, ChatResult, TokenUsage } from './provider.js';
import {
  AGENT_RESPONSE_SCHEMA,
  AGENT_RESPONSE_ZOD_SCHEMA,
  executeToolCall,
  TOOL_DEFINITIONS,
} from './tools.js';
import type { AgentEnvironment, HandoffRequest } from './tools.js';
import { MAX_MESSAGE_CHARS } from './constants.js';
import { handoffClosingMessage } from './handoff.js';
import { buildConversationMessages } from './history.js';
import { buildSystemPrompt } from './prompt.js';
import {
  checkReply,
  customerMentionedFirstName,
  mentionsTransferText,
  type ReplyCheckResult,
  type ReplyViolationCode,
} from './post-process.js';
import { applySlots } from './slots.js';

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
  qualificationComplete: boolean;
  handoffClosingMessageIndex: number | null;
  dropped: ReplyCheckResult['dropped'];
  slots: ReplySlots | null;
  contact: ContactSnapshot;
  violations: { attempt: 1 | 2; codes: ReplyViolationCode[] }[];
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

function responseData(content: string | null) {
  if (content === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }
  const parsed = AGENT_RESPONSE_ZOD_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function buildTurnResult(
  messages: string[],
  notes: string[],
  toolCalls: RecordedToolCall[],
  handoff: TurnResult['handoff'],
  handoffClosingMessageIndex: number | null,
  rounds: number,
  usage: TokenUsage,
  model: string,
  latencyMs: number,
  error: string | null,
  systemPrompt: string,
  inputMessages: ChatMessage[],
  dropped: ReplyCheckResult['dropped'],
  slots: ReplySlots | null,
  contact: ContactSnapshot,
  qualificationComplete: boolean,
  violations: TurnResult['violations'],
): TurnResult {
  return {
    messages,
    notes,
    toolCalls,
    handoff,
    qualificationComplete,
    handoffClosingMessageIndex,
    dropped,
    slots,
    contact,
    violations,
    usage,
    model,
    latencyMs,
    rounds,
    error,
    systemPrompt,
    inputMessages,
  };
}

function isQualificationComplete(contact: ContactSnapshot): boolean {
  return (
    contact.name !== null &&
    contact.city !== null &&
    contact.modelInterest !== null
  );
}

function currentTurnCustomerTexts(history: HistoryMessage[]): string[] {
  let lastOutgoingIndex = -1;
  for (const [index, message] of history.entries()) {
    if (message.direction === 'out') lastOutgoingIndex = index;
  }

  return history
    .slice(lastOutgoingIndex + 1)
    .flatMap((message) =>
      message.direction === 'in'
        ? [message.body, message.caption, message.transcript].filter(
            (text): text is string => text !== null,
          )
        : [],
    );
}

function normalizeQuestion(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/gu, ' ')
    .trim();
}

function handoffQuestionForTurn(
  handoff: HandoffRequest,
  customerTexts: string[],
): HandoffRequest {
  if (handoff.reason !== 'cannot_answer') {
    return { ...handoff, question: null };
  }

  const suppliedQuestion = handoff.question;
  const normalizedQuestion =
    suppliedQuestion === null ? '' : normalizeQuestion(suppliedQuestion);
  const isGrounded =
    normalizedQuestion !== '' &&
    customerTexts.some((text) =>
      normalizeQuestion(text).includes(normalizedQuestion),
    );
  const question = isGrounded
    ? suppliedQuestion
    : (customerTexts.at(-1) ?? null);

  return {
    ...handoff,
    question: question === null ? null : [...question].slice(0, 500).join(''),
  };
}

function storeIsOpen(config: AgentConfig, now: Date): boolean {
  const openingHours: OpeningHours = config.openingHours.map((entry) => ({
    weekday: entry.weekday as OpeningHours[number]['weekday'],
    opensAt: entry.opens_at
      ? (entry.opens_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['opensAt']
        >)
      : null,
    closesAt: entry.closes_at
      ? (entry.closes_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['closesAt']
        >)
      : null,
    closed: entry.closed,
  }));
  const holidays: Holiday[] = config.upcomingHolidays.map(({ date }) => ({
    date: date as Holiday['date'],
  }));

  return isWithinOpeningHours(
    now,
    new Date(now.getTime() + 1),
    openingHours,
    holidays,
  );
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
  let replyAttempt = 0;
  let finalMessages: string[] = [];
  let finalNotes: string[] = [];
  let finalCheck: ReplyCheckResult | null = null;
  let slots: ReplySlots | null = null;
  let invalidReplyFallback = false;
  let priceFallback = false;
  const violations: TurnResult['violations'] = [];
  const customerTexts = history.flatMap((message) =>
    message.direction === 'in'
      ? [message.body, message.caption, message.transcript].filter(
          (text): text is string => text !== null,
        )
      : [],
  );
  const turnCustomerTexts = currentTurnCustomerTexts(history);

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
          contact,
        );
        recordedToolCalls.push({
          name: toolCall.name,
          arguments: parseArguments(toolCall.arguments),
          result: execution.result,
        });
        if (execution.contact) contact = execution.contact;
        if (execution.handoff) handoff = execution.handoff;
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

    const decoded = responseData(result.content);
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
    slots = decoded.slots;

    const slotName = decoded.slots.name;
    const checked = checkReply(decoded.messages, {
      can_state_prices: config.settings.can_state_prices,
      maxMessageChars: MAX_MESSAGE_CHARS,
      sellerFirstNames: config.sellerFirstNames,
      contactNames: [
        contact.name,
        ...(customerMentionedFirstName(slotName, customerTexts)
          ? [slotName]
          : []),
      ],
    });
    finalCheck = checked;
    if (checked.violations.length === 0) {
      finalMessages = checked.messages;
      break;
    }

    replyAttempt += 1;
    violations.push({
      attempt: Math.min(replyAttempt, 2) as 1 | 2,
      codes: checked.violations,
    });
    if (replyAttempt === 1 && !isLastRound) {
      messages.push({
        role: 'assistant',
        content: result.content,
      });
      const corrections: Record<ReplyViolationCode, string> = {
        too_many_messages: 'use no máximo 3 mensagens curtas',
        too_many_questions: 'só uma mensagem pode ter pergunta',
        waiting_phrase: 'não use frases de espera',
        price:
          'não informe preço, valor de parcela, número de parcelas nem faixa de valor',
        financing: 'não ofereça financiamento',
        loan: 'não fale de consignado, empréstimo ou crédito',
        seller_name: 'não diga o nome de vendedores',
        empty: 'não envie mensagens vazias',
      };
      messages.push({
        role: 'user',
        content: `Reescreva a resposta corrigindo: ${checked.violations
          .map((code) => corrections[code])
          .join('; ')}. Responda no mesmo formato JSON.`,
      });
      continue;
    }

    if (checked.violations.every((code) => code === 'price')) {
      finalMessages = checked.messages.slice(0, 3);
      priceFallback = true;
    } else {
      finalMessages = [];
      invalidReplyFallback = true;
    }
    break;
  }

  if (slots !== null) {
    const update = applySlots(slots, {
      contact,
      inventory,
      customerTexts,
    });
    let result: unknown = { skipped: 'no_changes' };
    if (Object.keys(update).length > 0) {
      const updatedContact = await env.updateContact(update);
      result = updatedContact;
      if (!('error' in updatedContact)) contact = updatedContact;
    }
    recordedToolCalls.push({ name: 'slots', arguments: slots, result });
  }

  const contactQualified = isQualificationComplete(contact);
  const qualificationComplete = error === null && contactQualified;

  if (invalidReplyFallback) {
    handoff = {
      reason: 'cannot_answer',
      qualificationComplete: contactQualified,
      question: null,
      source: 'forced_invalid_reply',
    };
  } else if (finalCheck?.mentionsTransfer) {
    if (!handoff) {
      handoff = {
        reason: 'other',
        qualificationComplete: contactQualified,
        question: null,
        source: 'forced_transfer_text',
      };
    }
  } else if (priceFallback) {
    if (!handoff) {
      handoff = {
        reason: 'price_question',
        qualificationComplete: contactQualified,
        question: null,
        source: 'forced_price',
      };
    }
  }

  if (
    !handoff &&
    config.settings.handoff_on_qualified &&
    qualificationComplete
  ) {
    handoff = {
      reason: 'qualified',
      qualificationComplete,
      question: null,
      source: 'forced_qualified',
    };
  }

  if (handoff?.reason === 'qualified') {
    handoff = { ...handoff, qualificationComplete: contactQualified };
  }

  let handoffClosingMessageIndex: number | null = null;
  if (handoff) {
    handoff = handoffQuestionForTurn(handoff, turnCustomerTexts);
    if (handoff.reason === 'spam') {
      finalMessages = [];
    } else if (
      handoff.reason === 'financing' ||
      handoff.reason === 'wrong_number' ||
      handoff.reason === 'no_interest' ||
      handoff.reason === 'just_curious'
    ) {
      finalMessages = finalMessages.slice(-1);
      if (finalMessages[0] && mentionsTransferText(finalMessages[0])) {
        finalMessages = [];
      }
    }
    const closingMessage = handoffClosingMessage(
      handoff.reason,
      storeIsOpen(config, now),
    );
    if (closingMessage !== null) {
      handoffClosingMessageIndex = finalMessages.at(-1)?.trim().endsWith('?')
        ? finalMessages.length - 1
        : finalMessages.length;
      finalMessages.splice(handoffClosingMessageIndex, 0, closingMessage);
    }
  }

  return buildTurnResult(
    finalMessages,
    finalNotes,
    recordedToolCalls,
    handoff,
    handoffClosingMessageIndex,
    rounds,
    usage,
    model,
    latencyMs,
    error,
    systemPrompt,
    inputMessages,
    finalCheck?.dropped ?? [],
    slots,
    contact,
    qualificationComplete,
    violations,
  );
}
