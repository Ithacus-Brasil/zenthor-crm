import { isWithinOpeningHours } from '@zenthor/core';
import type { Holiday, OpeningHours } from '@zenthor/core';
import type {
  ContactSnapshot,
  AgentConfig,
  HistoryMessage,
  InventoryItem,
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
import { hasStock, offerableInventory } from './inventory.js';
import { buildSystemPrompt } from './prompt.js';
import { buildSystemPromptV2 } from './prompt-v2.js';
import {
  checkReply,
  customerMentionedFirstName,
  hasQuestion,
  splitSentences,
  stripLeadingGreeting,
  type ReplyCheckResult,
  type ReplyViolationCode,
} from './post-process.js';
import {
  applySlots,
  customerMentionedModel,
  mentionedModelIds,
} from './slots.js';
import { describeModels, hasDescription } from './model-description.js';
import type { AgentPlan } from './tools.js';
import { computeConversationState, nextQualificationSlot } from './state.js';
import type { ConversationState, PreviousTurn } from './state.js';

const MAX_ROUNDS = 5;
const softReplyViolations = new Set<ReplyViolationCode>(['unchosen_model']);
const autoFixedReplyViolations = new Set<ReplyViolationCode>([
  'grouped_models',
  'redirected_question',
  'missing_descriptions',
  'missing_question',
  'out_of_stock_offer',
  'extra_questions',
  'premature_handoff',
]);
const nameQuestionPattern = /como (posso|devo) te chamar|seu nome/i;
const goianiaQuestionPattern = /goi[aâ]nia\?/i;
const explicitCityQuestionPattern =
  /qual (é )?a sua cidade|de onde voc[eê]|em que cidade/i;
const modelOrUsageQuestionPattern =
  /qual (modelo|deles|dos modelos|te interessou|te chamou|você gostou|voc[eê] prefere)|pra qu[eê]|para qu[eê]|vai usar/i;
const modelQuestionPattern =
  /qual (modelo|deles|dos modelos|te interessou|te chamou|voc[eê] gostou|voc[eê] prefere)/i;
const personRequestPattern =
  /\b(falar|conversar|atendimento|atender)\s+(com\s+)?(um|uma|o|a|algum|alguma|alguem)?\s*(vendedor|vendedora|atendente|pessoa|humano|consultor|consultora|gerente|alguem)\b|\b(quero|prefiro|pode me (passar|transferir|encaminhar)|me (passa|transfere|encaminha)|chama|chame)\b[^.!?]{0,40}\b(vendedor|vendedora|atendente|humano|pessoa|consultor|consultora|gerente)\b/;

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim();
}

function customerAskedForPerson(texts: string[]): boolean {
  return texts.some((text) =>
    personRequestPattern.test(normalizeSearchText(text)),
  );
}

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
}): { prompt: string; state: ConversationState | null } {
  if (agentVersion === 'v2') {
    const state = computeConversationState({
      history,
      previousTurns,
      contact,
      inventory,
    });
    return {
      prompt: buildSystemPromptV2(config, inventory, contact, state, now),
      state,
    };
  }

  return {
    prompt: buildSystemPrompt(config, inventory, contact, now),
    state: null,
  };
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

function modelSpecSentences(
  message: string,
  inventory: InventoryItem[],
): { text: string; modelIds: Set<string>; isDescriptionSpec: boolean }[] {
  return splitSentences(message).map((text) => {
    const modelIds = mentionedModelIds([text], inventory);
    const normalized = text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('pt-BR');
    return {
      text,
      modelIds,
      isDescriptionSpec:
        modelIds.size >= 1 &&
        /\bautonomia\b|km por carga|\bcarga\b|\d+\s?kg\b|\bchuva\b|\bip\s?[\dx]\d\b|\d+\s?km\b(?!\s*(?:\/\s*h|por hora|p\/h))/u.test(
          normalized,
        ),
    };
  });
}

function missingDescriptionFallback(
  messages: string[],
  inventory: InventoryItem[],
  customerTexts: string[],
): string | null {
  const normalizedCustomerText = normalizeQuestion(customerTexts.join(' '));
  const mentionedIds = mentionedModelIds(customerTexts, inventory);
  const asksForEachModel = /como (e|sao) cada um|cada um deles/.test(
    normalizedCustomerText,
  );
  const asksForAComparison = /diferenca|compar(a|ar|acao)/.test(
    normalizedCustomerText,
  );
  const comparisonHasModelContext =
    mentionedIds.size >= 2 ||
    /\b(modelos?|motos?|entre eles|entre elas|deles|delas)\b/.test(
      normalizedCustomerText,
    );
  if (
    (!asksForEachModel && !(asksForAComparison && comparisonHasModelContext)) ||
    messages.some((message) =>
      modelSpecSentences(message, inventory).some(
        (sentence) => sentence.modelIds.size > 0,
      ),
    )
  ) {
    return null;
  }

  const offerable = offerableInventory(inventory);
  const candidates =
    mentionedIds.size >= 2
      ? inventory.filter((item) => mentionedIds.has(item.productId))
      : offerable.length > 0
        ? offerable
        : inventory;
  const describable = candidates.filter((item) => hasDescription(item));
  if (describable.length < 2) return null;

  return describeModels(describable) || null;
}

type LocatedQuestionSentence = {
  messageIndex: number;
  sentenceIndex: number;
  sentence: string;
  sentences: string[];
};

function lastQuestionSentence(
  messages: readonly string[],
): LocatedQuestionSentence | null {
  for (
    let messageIndex = messages.length - 1;
    messageIndex >= 0;
    messageIndex -= 1
  ) {
    const sentences = splitSentences(messages[messageIndex]!);
    for (
      let sentenceIndex = sentences.length - 1;
      sentenceIndex >= 0;
      sentenceIndex -= 1
    ) {
      const sentence = sentences[sentenceIndex]!;
      if (hasQuestion(sentence)) {
        return { messageIndex, sentenceIndex, sentence, sentences };
      }
    }
  }
  return null;
}

function filterMessagesBySentence(
  messages: string[],
  shouldRemoveSentence: (sentence: string) => boolean,
): { messages: string[]; removed: boolean } {
  let removed = false;
  const filteredMessages = messages
    .map((message) => {
      const sentences = splitSentences(message);
      const keptSentences = sentences.filter((sentence) => {
        if (!shouldRemoveSentence(sentence)) return true;
        removed = true;
        return false;
      });
      return keptSentences.length === sentences.length
        ? message
        : keptSentences.join(' ');
    })
    .filter(Boolean);

  return { messages: filteredMessages, removed };
}

function missingQuestionSlot(
  state: ConversationState,
): NonNullable<ConversationState['nextAskSlot']> | null {
  if (state.nextAskSlot !== null) return state.nextAskSlot;
  return (
    (['model', 'name', 'city'] as const).find(
      (slot) => !state[slot].known && !state[slot].settled,
    ) ?? null
  );
}

function qualificationQuestion(
  slot: NonNullable<ConversationState['nextAskSlot']>,
  state: ConversationState,
  contact: ContactSnapshot,
): string {
  if (slot === 'name') {
    return state.name.asked === 0
      ? 'Pra eu já deixar tudo anotado pro vendedor, como posso te chamar?'
      : 'E qual é o seu nome? Assim o vendedor já sabe com quem vai falar.';
  }
  if (slot === 'model') {
    return state.model.asked === 0
      ? 'Qual modelo te interessou mais?'
      : 'Algum desses modelos te chamou mais atenção?';
  }
  if (state.city.asked === 0) {
    return 'Você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
  }
  const firstName = contact.name?.trim().split(/\s+/u, 1)[0];
  return firstName
    ? `E você é de Goiânia, ${firstName}? Pergunto pra ver se dá pra você vir conhecer na loja.`
    : 'E você é de Goiânia? Pergunto pra ver se dá pra você vir conhecer na loja.';
}

function outOfStockTarget(
  customerTexts: string[],
  contact: ContactSnapshot,
  inventory: InventoryItem[],
): InventoryItem | null {
  const mentionedIds = mentionedModelIds(customerTexts, inventory);
  const mentionedOutOfStock = inventory.find(
    (item) => mentionedIds.has(item.productId) && !hasStock(item),
  );
  if (mentionedOutOfStock) return mentionedOutOfStock;

  const contactModel = inventory.find(
    (item) => item.productId === contact.modelInterest?.productId,
  );
  return contactModel && !hasStock(contactModel) ? contactModel : null;
}

function closestInStockModel(
  target: InventoryItem,
  offerable: InventoryItem[],
): InventoryItem | null {
  let closest: InventoryItem | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  const fieldDifference = (
    left: number | null | undefined,
    right: number | null | undefined,
  ) => (left == null || right == null ? 1000 : Math.abs(left - right));

  for (const candidate of offerable) {
    const distance =
      fieldDifference(target.rangeKm, candidate.rangeKm) +
      fieldDifference(target.maxLoadKg, candidate.maxLoadKg);
    if (distance < closestDistance) {
      closest = candidate;
      closestDistance = distance;
    }
  }
  return closest;
}

function addOutOfStockOffer(
  messages: readonly string[],
  model: InventoryItem,
): string[] {
  const updatedMessages = [...messages];
  const question = lastQuestionSentence(updatedMessages);
  if (question !== null) {
    const remainingBeforeQuestion = question.sentences
      .slice(0, question.sentenceIndex)
      .join(' ');
    if (remainingBeforeQuestion) {
      updatedMessages[question.messageIndex] = remainingBeforeQuestion;
    } else {
      updatedMessages.splice(question.messageIndex, 1);
    }
  }

  const offer = `O mais parecido que temos em estoque é o ${model.label}. Posso te mostrar?`;
  if (updatedMessages.length < 3) {
    updatedMessages.push(offer);
  } else {
    const lastMessageIndex = updatedMessages.length - 1;
    updatedMessages[lastMessageIndex] =
      `${updatedMessages[lastMessageIndex]} ${offer}`.trim();
  }
  return updatedMessages;
}

function alignAskSlot(
  plan: AgentPlan | null,
  messages: readonly string[],
  state: ConversationState,
): AgentPlan | null {
  if (plan === null) return null;
  const question = lastQuestionSentence(messages)?.sentence;
  if (question === undefined) return plan;

  const askSlot = nameQuestionPattern.test(question)
    ? 'name'
    : goianiaQuestionPattern.test(question) ||
        explicitCityQuestionPattern.test(question)
      ? 'city'
      : plan.ask_slot;
  if (askSlot === plan.ask_slot) return plan;

  return {
    ...plan,
    ask_slot: askSlot,
    ask_style:
      askSlot === null
        ? null
        : state[askSlot].asked === 0
          ? 'first'
          : 'rephrase',
  };
}

function redirectQualificationQuestion(
  messages: readonly string[],
  plan: AgentPlan | null,
  state: ConversationState,
  contact: ContactSnapshot,
  describedText: string | undefined,
  inventory: InventoryItem[],
): {
  messages: string[];
  slot: 'name' | 'city' | null;
  clearAskSlot: boolean;
} | null {
  const slot = state.nextAskSlot;
  const locatedQuestion = lastQuestionSentence(messages);
  if (locatedQuestion === null) return null;
  const { messageIndex, sentenceIndex, sentence, sentences } = locatedQuestion;
  const questionSlot = nameQuestionPattern.test(sentence)
    ? 'name'
    : explicitCityQuestionPattern.test(sentence) ||
        (goianiaQuestionPattern.test(sentence) && !state.city.known)
      ? 'city'
      : null;
  const ignoredQuestion =
    questionSlot !== null && state[questionSlot].ignoredLastTurn;
  let redirectSlot: 'name' | 'city' | null = null;
  let clearAskSlot = false;

  if (ignoredQuestion) {
    if (slot === 'model' && modelQuestionPattern.test(sentence)) {
      return null;
    }
    if ((slot === 'name' || slot === 'city') && slot !== questionSlot) {
      redirectSlot = slot;
    } else {
      clearAskSlot = true;
    }
  } else if (slot === 'name' || slot === 'city') {
    const redirectsOtherSlot = questionSlot !== null && questionSlot !== slot;
    const redirectsModelOrUsage =
      questionSlot === null &&
      (plan?.ask_slot === 'model' ||
        modelOrUsageQuestionPattern.test(sentence));
    if (!redirectsOtherSlot && !redirectsModelOrUsage) return null;
    redirectSlot = slot;
  } else {
    return null;
  }

  const remainingBeforeQuestion = sentences.slice(0, sentenceIndex).join(' ');
  const updatedMessages = [...messages];

  if (remainingBeforeQuestion) {
    updatedMessages[messageIndex] = remainingBeforeQuestion;
  } else {
    updatedMessages.splice(messageIndex, 1);
  }
  if (redirectSlot === null && updatedMessages.length === 0) {
    return null;
  }

  if (redirectSlot !== null) {
    const redirectedQuestion = qualificationQuestion(
      redirectSlot,
      state,
      contact,
    );
    const lastMessage = updatedMessages.at(-1);
    const lastMessageHasDescription =
      lastMessage !== undefined &&
      (lastMessage === describedText ||
        modelSpecSentences(lastMessage, inventory).some(
          (candidate) => candidate.isDescriptionSpec,
        ));
    const shouldUseSeparateMessage =
      !remainingBeforeQuestion || lastMessageHasDescription;

    if (shouldUseSeparateMessage && updatedMessages.length < 3) {
      updatedMessages.push(redirectedQuestion);
    } else if (updatedMessages.length === 0) {
      updatedMessages.push(redirectedQuestion);
    } else {
      const lastMessageIndex = updatedMessages.length - 1;
      updatedMessages[lastMessageIndex] =
        `${updatedMessages[lastMessageIndex]} ${redirectedQuestion}`.trim();
    }
  }

  return { messages: updatedMessages, slot: redirectSlot, clearAskSlot };
}

function replaceRepeatedQualificationQuestion(
  messages: readonly string[],
  history: readonly HistoryMessage[],
  plan: AgentPlan | null,
  state: ConversationState,
  contact: ContactSnapshot,
): {
  messages: string[];
  slot: NonNullable<ConversationState['nextAskSlot']>;
} | null {
  const question = lastQuestionSentence(messages);
  if (question === null) return null;

  const slot = nameQuestionPattern.test(question.sentence)
    ? 'name'
    : explicitCityQuestionPattern.test(question.sentence) ||
        (goianiaQuestionPattern.test(question.sentence) && !state.city.known)
      ? 'city'
      : plan?.ask_slot === 'model'
        ? 'model'
        : null;
  if (slot === null) return null;

  const normalizedQuestion = normalizeQuestion(question.sentence);
  const wasAskedBefore = history.some(
    ({ direction, body }) =>
      direction === 'out' &&
      body !== null &&
      splitSentences(body).some(
        (sentence) =>
          sentence.includes('?') &&
          normalizeQuestion(sentence) === normalizedQuestion,
      ),
  );
  if (!wasAskedBefore) return null;

  const replacement = qualificationQuestion(slot, state, contact);
  if (normalizeQuestion(replacement) === normalizedQuestion) return null;

  const updatedMessages = [...messages];
  const remainingBeforeQuestion = question.sentences
    .slice(0, question.sentenceIndex)
    .join(' ');
  updatedMessages[question.messageIndex] = remainingBeforeQuestion
    ? `${remainingBeforeQuestion} ${replacement}`
    : replacement;
  return { messages: updatedMessages, slot };
}

function applyModelDescriptions(
  messages: string[],
  inventory: InventoryItem[],
  describedText?: string,
): string[] {
  if (describedText !== undefined) {
    if (
      !modelSpecSentences(describedText, inventory).some(
        (sentence) => sentence.isDescriptionSpec,
      )
    ) {
      const combined = [
        describedText,
        ...applyModelDescriptions(messages, inventory),
      ];
      return combined.length <= 3
        ? combined
        : [...combined.slice(0, 2), combined.slice(2).join(' ')];
    }

    const remaining = messages.flatMap((message) => {
      const text = modelSpecSentences(message, inventory)
        .filter((sentence) => !sentence.isDescriptionSpec)
        .map((sentence) => sentence.text)
        .join(' ');
      return text ? [text] : [];
    });
    while (remaining.length > 2) remaining.shift();
    return [describedText, ...remaining];
  }

  return messages.map((message) => {
    const sentences = modelSpecSentences(message, inventory);
    if (
      !sentences.some(
        (sentence) => sentence.isDescriptionSpec && sentence.modelIds.size >= 2,
      )
    ) {
      return message;
    }

    const modelIds = new Set(
      sentences
        .filter((sentence) => sentence.isDescriptionSpec)
        .flatMap((sentence) => [...sentence.modelIds]),
    );
    const description = describeModels(
      inventory.filter((item) => modelIds.has(item.productId)),
    );
    if (!description) return message;

    const remaining = sentences
      .filter((sentence) => !sentence.isDescriptionSpec)
      .map((sentence) => sentence.text)
      .join(' ');
    return remaining ? `${description}\n${remaining}` : description;
  });
}

function applyV2Welcome(
  messages: string[],
  greeted: boolean,
  storeName: string,
): string[] {
  if (messages.length === 0) return messages;
  const welcome = `Olá, tudo bem? Seja bem-vindo à ${storeName}!`;

  if (!greeted && messages[0]!.startsWith(welcome)) {
    return [
      messages[0]!,
      ...messages
        .slice(1)
        .map(stripLeadingGreeting)
        .filter((message) => message.length > 0),
    ];
  }

  const remaining = messages
    .map(stripLeadingGreeting)
    .filter((message) => message.length > 0);
  if (greeted) return remaining;
  if (remaining.length === 0) return [welcome];
  return remaining.length < 3
    ? [welcome, ...remaining]
    : [`${welcome} ${remaining[0]}`, ...remaining.slice(1)];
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
  const initialPrompt = systemPromptForTurn({
    agentVersion,
    config,
    inventory,
    contact,
    history,
    previousTurns,
    now,
  });
  let systemPrompt = initialPrompt.prompt;
  const turnStartState = initialPrompt.state;
  const greeted = initialPrompt.state?.greeted ?? false;
  const messages: ChatMessage[] = [
    { role: 'system' as const, content: systemPrompt },
    ...buildConversationMessages(history),
  ];
  const inputMessages = structuredClone(messages);
  const recordedToolCalls: RecordedToolCall[] = [];
  const availableTools =
    agentVersion === 'v2'
      ? TOOL_DEFINITIONS
      : TOOL_DEFINITIONS.filter((tool) => tool.name !== 'describe_models');
  let toolDescribedText: string | undefined;
  let finalDescribedText: string | undefined;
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
        tools: availableTools,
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
        if (execution.describedText !== undefined) {
          toolDescribedText = execution.describedText;
        }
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
      }).prompt;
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
    let fallbackForThisAttempt: string | undefined;
    if (agentVersion === 'v2' && toolDescribedText === undefined) {
      const fallbackDescription = missingDescriptionFallback(
        checked.messages,
        inventory,
        turnCustomerTexts,
      );
      if (fallbackDescription !== null) {
        fallbackForThisAttempt = fallbackDescription;
        checked.violations.push('missing_descriptions');
      }
    }
    const describedTextForAttempt = toolDescribedText ?? fallbackForThisAttempt;
    finalDescribedText = describedTextForAttempt;
    const hardViolations = checked.violations.filter(
      (code) =>
        !autoFixedReplyViolations.has(code) &&
        !softReplyViolations.has(code) &&
        !(agentVersion === 'v2' && code === 'too_many_questions'),
    );
    const retryViolations = checked.violations.filter(
      (code) => !autoFixedReplyViolations.has(code),
    );
    const autoFixedMessages =
      agentVersion === 'v2'
        ? applyModelDescriptions(
            checked.messages,
            inventory,
            describedTextForAttempt,
          )
        : checked.messages;
    finalCheck = checked;
    if (
      hardViolations.length === 0 &&
      (retryViolations.length === 0 || replyAttempt >= 1 || isLastRound)
    ) {
      if (checked.violations.length > 0) {
        violations.push({
          attempt: Math.min(replyAttempt + 1, 2) as 1 | 2,
          codes: checked.violations,
        });
      }
      finalMessages = autoFixedMessages;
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
        too_many_questions: 'faça uma pergunta só',
        extra_questions: 'faça uma pergunta só',
        waiting_phrase: 'não use frases de espera',
        price:
          'não informe preço, valor de parcela, número de parcelas nem faixa de valor',
        financing: 'não ofereça financiamento',
        loan: 'não fale de consignado, empréstimo ou crédito',
        seller_name: 'não diga o nome de vendedores',
        grouped_models:
          'descreva cada modelo numa linha própria, com os mesmos atributos, nunca dois modelos na mesma frase, mesmo quando os números são iguais',
        redirected_question:
          'siga a próxima pergunta de qualificação, sem perguntar o modelo ou o uso antes da hora',
        missing_descriptions:
          'inclua as descrições disponíveis dos modelos comparados',
        missing_question:
          'termine com a próxima pergunta de qualificação, se ainda houver uma',
        out_of_stock_offer:
          'ofereça um modelo semelhante que esteja em estoque',
        premature_handoff:
          'só chame handoff qualified quando nome, modelo e cidade estiverem completos',
        unchosen_model:
          'o cliente ainda não escolheu um modelo: não descreva um modelo só nem suponha qual é; se ele perguntou o preço, diga que nossos modelos estão na mesma faixa de preço e, se o nome não é conhecido, pergunte o nome e qual modelo ele gostou mais numa pergunta só',
        empty: 'não envie mensagens vazias',
      };
      messages.push({
        role: 'user',
        content: `Reescreva a resposta corrigindo: ${retryViolations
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

  const computedFinalState =
    agentVersion === 'v2'
      ? computeConversationState({
          history,
          previousTurns,
          contact,
          inventory,
        })
      : null;
  const slotBecameKnown =
    turnStartState !== null &&
    computedFinalState !== null &&
    (['name', 'model', 'city'] as const).some(
      (slot) => !turnStartState[slot].known && computedFinalState[slot].known,
    );
  const finalState =
    computedFinalState === null || !slotBecameKnown
      ? computedFinalState
      : (() => {
          const name = { ...computedFinalState.name, ignoredLastTurn: false };
          const model = { ...computedFinalState.model, ignoredLastTurn: false };
          const city = { ...computedFinalState.city, ignoredLastTurn: false };
          return {
            ...computedFinalState,
            name,
            model,
            city,
            nextAskSlot: nextQualificationSlot({ name, model, city }),
          };
        })();
  const hasUnsettledSlot =
    finalState !== null &&
    (['model', 'name', 'city'] as const).some(
      (candidate) =>
        !finalState[candidate].known && !finalState[candidate].settled,
    );
  const contactQualified =
    agentVersion === 'v2'
      ? isQualificationCompleteV2(contact, finalState!.city.asked)
      : isQualificationComplete(contact);
  const prematureQualified =
    agentVersion === 'v2' &&
    handoff?.reason === 'qualified' &&
    !contactQualified &&
    hasUnsettledSlot;
  const qualificationComplete = error === null && contactQualified;
  const recordPrematureHandoffViolation = () => {
    const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
    const lastViolation = violations.at(-1);
    if (lastViolation?.attempt === attempt) {
      if (!lastViolation.codes.includes('premature_handoff')) {
        lastViolation.codes.push('premature_handoff');
      }
    } else {
      violations.push({ attempt, codes: ['premature_handoff'] });
    }
  };

  if (prematureQualified) {
    handoff = null;
    if (finalPlan?.goal_now === 'handoff') {
      finalPlan = { ...finalPlan, goal_now: 'qualify' };
    }
    recordPrematureHandoffViolation();
  }

  const prematureTransferText =
    agentVersion === 'v2' &&
    !prematureQualified &&
    !priceFallbackMessage &&
    !invalidReplyFallback &&
    finalCheck?.mentionsTransfer === true &&
    handoff === null &&
    hasUnsettledSlot &&
    !customerAskedForPerson(turnCustomerTexts);
  if (prematureTransferText) recordPrematureHandoffViolation();

  if (priceFallbackMessage) {
    handoff = null;
  } else if (invalidReplyFallback) {
    handoff = {
      reason: 'cannot_answer',
      qualificationComplete: contactQualified,
      question: null,
      source: 'forced_invalid_reply',
    };
  } else if (
    !prematureQualified &&
    !prematureTransferText &&
    finalCheck?.mentionsTransfer
  ) {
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

  if (handoff) {
    handoff = handoffQuestionForTurn(handoff, turnCustomerTexts);
    if (isDisqualifyingReason(handoff.reason)) finalMessages = [];
    else if (agentVersion === 'v2' && handoff.reason !== 'workshop') {
      finalMessages = finalMessages.filter((message) => !hasQuestion(message));
    }
  }

  if (agentVersion === 'v2') {
    finalMessages = applyV2Welcome(finalMessages, greeted, config.store.name);
  }

  if (
    agentVersion === 'v2' &&
    error === null &&
    handoff === null &&
    finalMessages.length === 0 &&
    !hasUnsettledSlot
  ) {
    handoff = {
      reason: 'qualified',
      qualificationComplete: contactQualified,
      question: null,
      source: 'forced_qualified',
    };
  }

  let handoffClosingMessageIndex: number | null = null;
  if (handoff) {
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

  if (agentVersion === 'v2' && finalState !== null && error === null) {
    let clearAskSlotAfterAlign = false;
    const offerable = offerableInventory(inventory);
    const recordExtraQuestions = () => {
      const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
      const lastViolation = violations.at(-1);
      if (lastViolation?.attempt === attempt) {
        if (!lastViolation.codes.includes('extra_questions')) {
          lastViolation.codes.push('extra_questions');
        }
      } else {
        violations.push({ attempt, codes: ['extra_questions'] });
      }
    };
    if (handoff === null) {
      if (offerable.length === 0) {
        const stockAvailabilityQuestionPattern =
          /\b(em estoque|dispon[ií]ve(l|is))\b/i;
        const filtered = filterMessagesBySentence(
          finalMessages,
          (sentence) =>
            hasQuestion(sentence) &&
            stockAvailabilityQuestionPattern.test(sentence),
        );
        if (filtered.removed) {
          finalMessages = filtered.messages;
          recordExtraQuestions();
        }
      }
      const redirected = redirectQualificationQuestion(
        finalMessages,
        finalPlan,
        finalState,
        contact,
        finalDescribedText,
        inventory,
      );
      if (redirected !== null) {
        clearAskSlotAfterAlign = redirected.clearAskSlot;
        finalMessages = redirected.messages;
        if (finalPlan !== null) {
          finalPlan =
            redirected.slot === null
              ? { ...finalPlan, ask_slot: null, ask_style: null }
              : {
                  ...finalPlan,
                  ask_slot: redirected.slot,
                  ask_style:
                    finalState[redirected.slot].asked === 0
                      ? 'first'
                      : 'rephrase',
                };
        }
        const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
        const lastViolation = violations.at(-1);
        if (lastViolation?.attempt === attempt) {
          lastViolation.codes.push('redirected_question');
        } else {
          violations.push({
            attempt,
            codes: ['redirected_question'],
          });
        }
      }
      const repeatedQuestion = replaceRepeatedQualificationQuestion(
        finalMessages,
        history,
        finalPlan,
        finalState,
        contact,
      );
      if (repeatedQuestion !== null) {
        finalMessages = repeatedQuestion.messages;
        clearAskSlotAfterAlign = false;
        if (finalPlan !== null) {
          finalPlan = {
            ...finalPlan,
            ask_slot: repeatedQuestion.slot,
            ask_style:
              finalState[repeatedQuestion.slot].asked === 0
                ? 'first'
                : 'rephrase',
          };
        }
        const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
        const lastViolation = violations.at(-1);
        if (lastViolation?.attempt === attempt) {
          if (!lastViolation.codes.includes('redirected_question')) {
            lastViolation.codes.push('redirected_question');
          }
        } else {
          violations.push({ attempt, codes: ['redirected_question'] });
        }
      }
      const target = outOfStockTarget(turnCustomerTexts, contact, inventory);
      const alternative =
        target === null ? null : closestInStockModel(target, offerable);
      const mentionedModelIdsInReply = mentionedModelIds(
        finalMessages,
        inventory,
      );
      if (
        /esgotad/i.test(finalMessages.join(' ')) &&
        offerable.length > 0 &&
        !offerable.some(({ productId }) =>
          mentionedModelIdsInReply.has(productId),
        ) &&
        alternative !== null
      ) {
        finalMessages = addOutOfStockOffer(finalMessages, alternative);
        if (finalPlan !== null) {
          finalPlan = { ...finalPlan, ask_slot: null, ask_style: null };
        }
        const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
        const lastViolation = violations.at(-1);
        if (lastViolation?.attempt === attempt) {
          lastViolation.codes.push('out_of_stock_offer');
        } else {
          violations.push({ attempt, codes: ['out_of_stock_offer'] });
        }
      }
      const slot = finalState ? missingQuestionSlot(finalState) : null;
      if (
        error === null &&
        !finalMessages.some(hasQuestion) &&
        hasUnsettledSlot &&
        slot !== null &&
        finalState !== null
      ) {
        const question = qualificationQuestion(slot, finalState, contact);
        if (finalMessages.length < 3) {
          finalMessages.push(question);
        } else {
          finalMessages[finalMessages.length - 1] =
            `${finalMessages.at(-1)} ${question}`;
        }
        clearAskSlotAfterAlign = false;
        if (finalPlan !== null) {
          finalPlan = {
            ...finalPlan,
            ask_slot: slot,
            ask_style: finalState[slot].asked === 0 ? 'first' : 'rephrase',
          };
        }
        const attempt = Math.min(replyAttempt + 1, 2) as 1 | 2;
        const lastViolation = violations.at(-1);
        if (lastViolation?.attempt === attempt) {
          lastViolation.codes.push('missing_question');
        } else {
          violations.push({ attempt, codes: ['missing_question'] });
        }
      }
      const questionCount = finalMessages.reduce(
        (count, message) =>
          count + splitSentences(message).filter(hasQuestion).length,
        0,
      );
      if (questionCount > 1) {
        let questionIndex = 0;
        const lastQuestionIndex = questionCount - 1;
        const filtered = filterMessagesBySentence(finalMessages, (sentence) => {
          if (!hasQuestion(sentence)) return false;
          const keep = questionIndex === lastQuestionIndex;
          questionIndex += 1;
          return !keep;
        });
        if (filtered.removed) {
          finalMessages = filtered.messages;
          recordExtraQuestions();
        }
      }
    }
    finalPlan = alignAskSlot(finalPlan, finalMessages, finalState);
    if (clearAskSlotAfterAlign && finalPlan !== null) {
      finalPlan = { ...finalPlan, ask_slot: null, ask_style: null };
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
  if (contact.modelInterest !== null) {
    return 'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar?';
  }
  if (contact.name === null) {
    return 'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Como posso te chamar, e qual modelo você viu?';
  }
  return 'Nossos modelos estão na mesma faixa de preço, e o valor exato com as condições de pagamento quem passa é o vendedor. Qual modelo você viu?';
}

function v2PriceFallbackPlan(
  plan: AgentPlan | null,
  contact: ContactSnapshot,
): AgentPlan | null {
  if (plan === null) return null;
  const askSlot =
    contact.modelInterest !== null || contact.name === null ? 'name' : 'model';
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
