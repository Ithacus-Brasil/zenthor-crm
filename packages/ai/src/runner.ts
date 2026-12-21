import { isWithinOpeningHours } from '@zenthor/core';
import type { Holiday, OpeningHours } from '@zenthor/core';
import type {
  ContactSnapshot,
  AgentConfig,
  HistoryMessage,
  ReplySlots,
} from './config-snapshot.js';
import type { AgentVersion } from './config.js';
import { AiNotAllowedError } from './guarded-llm.js';
import type { CallContext, GuardedLlm } from './guarded-llm.js';
import type { ChatMessage, ChatResult, TokenUsage } from './provider.js';
import {
  AGENT_RESPONSE_SCHEMA,
  AGENT_RESPONSE_SCHEMA_V2,
  AGENT_RESPONSE_ZOD_SCHEMA,
  AGENT_RESPONSE_ZOD_SCHEMA_V2,
  executeToolCall,
  TOOL_DEFINITIONS,
} from './tools.js';
import type { AgentEnvironment, HandoffRequest } from './tools.js';
import { MAX_MESSAGE_CHARS } from './constants.js';
import { handoffClosingMessage, isDisqualifyingReason } from './handoff.js';
import { buildConversationMessages } from './history.js';
import { buildSystemPrompt } from './prompt.js';
import { buildSystemPromptV2 } from './prompt-v2.js';
import {
  checkReply,
  customerMentionedFirstName,
  hasQuestion,
  type ReplyCheckResult,
  type ReplyViolationCode,
} from './post-process.js';
import { applySlots, customerMentionedModel } from './slots.js';
import type { AgentPlan } from './tools.js';
import { computeConversationState } from './state.js';
import type { PreviousTurn } from './state.js';

const MAX_ROUNDS = 5;
const softReplyViolations = new Set<ReplyViolationCode>([
  'grouped_models',
  'unchosen_model',
]);

export type RecordedToolCall = {
  name: string;
  arguments: unknown;
  result: unknown;
};

export type TurnResult = {
  messages: string[];
  notes: string[];
  plan: AgentPlan | null;
  agentVersion: AgentVersion;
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
  previousTurns: PreviousTurn[];
  agentVersion: AgentVersion;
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

function responseData(
  content: string | null,
  agentVersion: AgentVersion,
): {
  messages: string[];
  notes: string[];
  plan: AgentPlan | null;
  slots: ReplySlots;
} | null {
  if (content === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }

  if (agentVersion === 'v2') {
    const parsed = AGENT_RESPONSE_ZOD_SCHEMA_V2.safeParse(value);
    return parsed.success
      ? {
          messages: parsed.data.messages,
          notes: parsed.data.plan.why ? [parsed.data.plan.why] : [],
          plan: parsed.data.plan,
          slots: parsed.data.slots,
        }
      : null;
  }

  const parsed = AGENT_RESPONSE_ZOD_SCHEMA.safeParse(value);
  return parsed.success ? { ...parsed.data, plan: null } : null;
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
  plan: AgentPlan | null,
  agentVersion: AgentVersion,
): TurnResult {
  return {
    messages,
    notes,
    plan,
    agentVersion,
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

function isQualificationCompleteV2(
  contact: ContactSnapshot,
  cityAsked: number,
): boolean {
  return (
    contact.name !== null &&
    contact.modelInterest !== null &&
    (contact.city !== null || cityAsked >= 2)
  );
}

function systemPromptForTurn({
  agentVersion,
  config,
  inventory,
  contact,
  history,
  previousTurns,
  now,
}: {
  agentVersion: AgentVersion;
  config: AgentConfig;
  inventory: Awaited<ReturnType<AgentEnvironment['getInventory']>>;
  contact: ContactSnapshot;
  history: HistoryMessage[];
  previousTurns: PreviousTurn[];
  now: Date;
}): string {
  if (agentVersion === 'v2') {
    const state = computeConversationState({
      history,
      previousTurns,
      contact,
      inventory,
    });
    return buildSystemPromptV2(config, inventory, contact, state, now);
  }

  return buildSystemPrompt(config, inventory, contact, now);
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
  previousTurns,
  agentVersion,
  env,
  now,
}: RunAgentTurnInput): Promise<TurnResult> {
  let inventory = await env.getInventory();
  let contact = initialContact;
  let systemPrompt = systemPromptForTurn({
    agentVersion,
    config,
    inventory,
    contact,
    history,
    previousTurns,
    now,
  });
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
  let priceFallbackMessage = false;
  let finalPlan: AgentPlan | null = null;
  let planRetried = false;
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
          schema:
            agentVersion === 'v2'
              ? AGENT_RESPONSE_SCHEMA_V2
              : AGENT_RESPONSE_SCHEMA,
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
      systemPrompt = systemPromptForTurn({
        agentVersion,
        config,
        inventory,
        contact,
        history,
        previousTurns,
        now,
      });
      messages[0] = { role: 'system', content: systemPrompt };
      continue;
    }

    const decoded = responseData(result.content, agentVersion);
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
    finalNotes =
      agentVersion === 'v2'
        ? decoded.notes
        : decoded.notes
            .slice(0, 3)
            .map((note) => note.trim().slice(0, 120).trim())
            .filter(Boolean);
    finalPlan = decoded.plan;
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
      inventory: agentVersion === 'v2' ? inventory : undefined,
      unchosenModel:
        agentVersion === 'v2' &&
        contact.modelInterest === null &&
        !inventory.some((item) =>
          customerMentionedModel(item, customerTexts, inventory),
        ),
    });
    const hardViolations = checked.violations.filter(
      (code) => !softReplyViolations.has(code),
    );
    finalCheck = checked;
    if (
      hardViolations.length === 0 &&
      (checked.violations.length === 0 || replyAttempt >= 1 || isLastRound)
    ) {
      if (checked.violations.length > 0) {
        violations.push({
          attempt: Math.min(replyAttempt + 1, 2) as 1 | 2,
          codes: checked.violations,
        });
      }
      finalMessages = checked.messages;
      const planCorrection =
        agentVersion === 'v2' && !planRetried && !isLastRound
          ? planConsistencyCorrection(
              decoded.plan,
              finalMessages,
              handoff,
              handoff !== null &&
                handoffClosingMessage(
                  handoff.reason,
                  storeIsOpen(config, now),
                ) !== null,
            )
          : null;
      if (planCorrection !== null) {
        planRetried = true;
        if (planCorrection.dropHandoff) handoff = null;
        messages.push({ role: 'assistant', content: result.content });
        messages.push({ role: 'user', content: planCorrection.instruction });
        continue;
      }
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
        grouped_models:
          'descreva cada modelo numa linha própria, com os mesmos atributos, nunca dois modelos na mesma frase, mesmo quando os números são iguais',
        unchosen_model:
          'o cliente ainda não escolheu um modelo: não descreva um modelo só nem suponha qual é; se ele perguntou o preço, diga que nossos modelos estão na mesma faixa de preço e pergunte qual ele gostou mais',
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

    if (
      hardViolations.length > 0 &&
      hardViolations.every((code) => code === 'price')
    ) {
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

  if (
    agentVersion === 'v2' &&
    priceFallback &&
    (handoff === null || handoff.reason === 'price_question') &&
    (contact.name === null || contact.modelInterest === null)
  ) {
    finalMessages = [v2PriceFallbackMessage(contact)];
    finalPlan = v2PriceFallbackPlan(finalPlan, contact);
    handoff = null;
    priceFallback = false;
    priceFallbackMessage = true;
  }

  const finalState =
    agentVersion === 'v2'
      ? computeConversationState({
          history,
          previousTurns,
          contact,
          inventory,
        })
      : null;
  const contactQualified =
    agentVersion === 'v2'
      ? isQualificationCompleteV2(contact, finalState!.city.asked)
      : isQualificationComplete(contact);
  const qualificationComplete = error === null && contactQualified;

  if (priceFallbackMessage) {
    handoff = null;
  } else if (invalidReplyFallback) {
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
    agentVersion === 'v2' &&
    handoff?.reason === 'price_question' &&
    (contact.name === null || contact.modelInterest === null)
  ) {
    handoff = null;
    if (finalMessages.length === 0) {
      finalMessages = [v2PriceFallbackMessage(contact)];
      finalPlan = v2PriceFallbackPlan(finalPlan, contact);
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
    if (isDisqualifyingReason(handoff.reason)) finalMessages = [];
    else if (agentVersion === 'v2' && handoff.reason !== 'workshop') {
      finalMessages = finalMessages.filter((message) => !hasQuestion(message));
    }
    const closingMessage = handoffClosingMessage(
      handoff.reason,
      storeIsOpen(config, now),
    );
    if (closingMessage !== null) {
      handoffClosingMessageIndex =
        agentVersion === 'v2' && handoff.reason !== 'workshop'
          ? finalMessages.length
          : finalMessages.at(-1)?.trim().endsWith('?')
            ? finalMessages.length - 1
            : finalMessages.length;
      finalMessages.splice(handoffClosingMessageIndex, 0, closingMessage);
    }
  }

  if (
    finalPlan !== null &&
    finalPlan.ask_slot !== null &&
    !finalMessages.some((message) => hasQuestion(message))
  ) {
    finalPlan = { ...finalPlan, ask_slot: null, ask_style: null };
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
    finalPlan,
    agentVersion,
  );
}

const JSON_FORMAT = 'Responda no mesmo formato JSON.';

function v2PriceFallbackMessage(contact: ContactSnapshot): string {
  return contact.modelInterest !== null
    ? 'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar?'
    : 'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Qual modelo você viu?';
}

function v2PriceFallbackPlan(
  plan: AgentPlan | null,
  contact: ContactSnapshot,
): AgentPlan | null {
  if (plan === null) return null;
  const askSlot = contact.modelInterest !== null ? 'name' : 'model';
  return {
    ...plan,
    ask_slot: askSlot,
    ask_style: plan.ask_slot === askSlot ? plan.ask_style : 'first',
  };
}

function planConsistencyCorrection(
  plan: AgentPlan | null,
  messages: readonly string[],
  handoff: HandoffRequest | null,
  hasClosingMessage: boolean,
): { instruction: string; dropHandoff: boolean } | null {
  if (plan === null) return null;
  if (handoff !== null && isDisqualifyingReason(handoff.reason)) return null;

  if (
    handoff === null &&
    (plan.goal_now === 'handoff' || plan.goal_now === 'close')
  ) {
    return {
      dropHandoff: false,
      instruction: `Seu plano diz goal_now ${plan.goal_now}, mas você não chamou a ferramenta handoff. Se o cliente deve ir para um vendedor ou ser desqualificado, chame handoff com o motivo certo (para financing, wrong_number, spam, no_interest e just_curious, deixe messages vazio). Se não, corrija o plano e responda o cliente. ${JSON_FORMAT}`,
    };
  }

  if (
    handoff?.reason === 'cannot_answer' &&
    handoff.source === 'tool' &&
    plan.goal_now !== 'handoff'
  ) {
    return {
      dropHandoff: true,
      instruction: `Você chamou handoff com cannot_answer, mas seu plano diz goal_now ${plan.goal_now}, ou seja, dá para responder com os dados do prompt. O handoff foi cancelado. Responda o cliente com esses dados; só chame handoff de novo se a resposta realmente não estiver no prompt. ${JSON_FORMAT}`,
    };
  }

  if (messages.length === 0 && handoff === null) {
    return {
      dropHandoff: false,
      instruction: `Você não escreveu nenhuma mensagem para o cliente. Escreva a resposta em messages, seguindo o seu plano. ${JSON_FORMAT}`,
    };
  }

  if (messages.length === 0 && !hasClosingMessage) {
    return {
      dropHandoff: false,
      instruction: `Você chamou handoff mas não escreveu nenhuma mensagem para o cliente. Escreva em messages uma mensagem curta que responda ou reconheça o pedido dele, sem pergunta. ${JSON_FORMAT}`,
    };
  }

  return null;
}
