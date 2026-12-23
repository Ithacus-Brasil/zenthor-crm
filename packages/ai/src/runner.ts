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
import type {
  ChatMessage,
  ChatResult,
  TokenUsage,
  ToolCall,
} from './provider.js';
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
import { offerableInventory } from './inventory.js';
import { buildSystemPrompt } from './prompt.js';
import { buildSystemPromptV2, formatChargeCost } from './prompt-v2.js';
import {
  checkReply,
  customerMentionedFirstName,
  hasQuestion,
  mentionsTransferText,
  splitSentences,
  stripLeadingGreeting,
  type ReplyCheckResult,
  type ReplyViolationCode,
} from './post-process.js';
import {
  applySlots,
  contactField,
  customerMentionedModel,
  mentionedModelIds,
  resolveModel,
} from './slots.js';
import type { AgentPlan } from './tools.js';
import { computeConversationState, nextQualificationSlot } from './state.js';
import type { ConversationState, PreviousTurn } from './state.js';

const MAX_ROUNDS = 5;
const autoFixedReplyViolations = new Set<ReplyViolationCode>([
  'missing_question',
  'extra_questions',
  'premature_handoff',
]);
const nameQuestionPattern =
  /\b(?:como (?:posso|devo) te chamar|seu nome|voc[eê] se chama)\b/iu;
const goianiaQuestionPattern = /goi[aâ]nia\?/i;
const explicitCityQuestionPattern =
  /qual (é )?a sua cidade|de onde voc[eê]|em que cidade/i;
const nameIntroductionPattern =
  /\b(aqui [eé](?:\s+[oa])?|sou o|sou a|meu nome [eé]|me chamo|eu sou)\s+\p{L}/iu;
const usageQuestionPattern = /pra qu[eê] voc[eê] mais usaria/i;
const modelPreferenceMessagePattern =
  /qual desses modelos voc[eê] mais gosta|qual (voc[eê] )?prefere/i;
const personRequestPattern =
  /\b(falar|conversar|atendimento|atender)\s+(com\s+)?(um|uma|o|a|algum|alguma|alguem)?\s*(vendedor|vendedora|atendente|pessoa|humano|consultor|consultora|gerente|alguem)\b|\b(quero|prefiro|pode me (passar|transferir|encaminhar)|me (passa|transfere|encaminha)|chama|chame)\b[^.!?]{0,40}\b(vendedor|vendedora|atendente|humano|pessoa|consultor|consultora|gerente)\b/;
const customerPriceQuestionPattern =
  /\b(quanto (que )?(custa|ta|tá|fica|sai|e|é)|qual (e |é )?(o )?(preco|valor)|preco|valor)\b/;
const customerPriceChargePattern = /carga|carregar|recarga|entrega|frete/;
const chargeCostContextPattern =
  /\b(?:custo|custos)\b[^.!?]*\b(?:carga|carregar|recarga|andar)\b[^.!?]*$/u;
const affirmativeReplyPattern =
  /^(sim|s|pode|pode sim|claro|quero|gostaria|bora|vamos|ok|beleza|com certeza|uhum|isso)\b/u;
const negativeReplyPattern = /^(nao|n|agora nao|depois)\b/u;
const photoRequestPattern = /\b(foto|fotos|imagem|imagens|video)\b/u;
const lineupRequestPattern =
  /\b(modelos?|fotos?|catalogo|quais (voces )?tem|que motos)\b/u;
const lineupRefusalPattern =
  /\b(?:nao (?:(?:me|nos|te) )?(?:precisa(?: (?:mandar|enviar))?|quero|manda|mande|envia|envie)|sem)\b(?:\s+\S+){0,2}\s+(?:os |as )?(?:modelos?|fotos?|catalogo)\b/u;
const lineupTriggerPattern =
  /\b(modelos?|quais (voces )?tem|que motos|fotos?|catalogo|diferenca|preco|valor|quanto (que )?(custa|ta|fica|sai|e)|financ\w*|parcel\w*|pagamento|pagar|cartao|pix)\b/u;
const lineupExclusionPattern =
  /\b(abre|abrem|aberto|aberta|horario|endereco|onde fica|visitar|visita|conhecer a loja)\b/u;
const lineupPermissionPattern = /posso te mandar os nossos modelos\?$/iu;
const lineupCountSentencePattern =
  /\btrabalhamos atualmente com \d+ modelos?\b/iu;
const negatedModelMentionPattern =
  /\bnao (quero|gostei|gosto|curti|curto|vou querer|me interess\w*)\b/gu;

type VisitReplyKind = 'affirmative' | 'negative';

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

function customerAskedPrice(texts: string[]): boolean {
  return texts.some((text) =>
    splitSentences(text).some((sentence) => {
      const normalized = normalizeSearchText(sentence);
      return (
        customerPriceQuestionPattern.test(normalized) &&
        !customerPriceChargePattern.test(normalized)
      );
    }),
  );
}

function affirmativeReply(texts: string[]): boolean {
  if (texts.some((text) => text.includes('?'))) return false;
  return affirmativeReplyPattern.test(normalizeSearchText(texts.join(' ')));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function visitReplyForTurn(
  lastAiMessage: string | null,
  customerTexts: string[],
): VisitReplyKind | null {
  if (customerTexts.some((text) => text.includes('?'))) return null;
  if (
    lastAiMessage === null ||
    !/gostaria de marcar uma visita\?$/iu.test(lastAiMessage.trim())
  ) {
    return null;
  }

  const normalizedText = normalizeSearchText(customerTexts.join(' '));
  if (affirmativeReply(customerTexts)) return 'affirmative';
  if (negativeReplyPattern.test(normalizedText)) return 'negative';
  return null;
}

function maskKnownChargeCost(
  messages: string[],
  chargeCosts: ReadonlySet<number>,
): { messages: string[]; restore: (message: string) => string } {
  const formattedChargeCosts = [...chargeCosts].map(formatChargeCost);
  if (formattedChargeCosts.length === 0) {
    return { messages, restore: (message) => message };
  }

  const amountPattern = new RegExp(
    `(?<![\\p{L}\\d])(?:${formattedChargeCosts
      .map((amount) => escapeRegExp(amount).replace(/ /gu, '\\s*'))
      .join('|')})(?![\\p{L}\\d]|[.,]\\d)`,
    'giu',
  );
  const replacements = new Map<string, string>();
  let replacementIndex = 0;
  const maskedMessages = messages.map((message) =>
    message.replace(amountPattern, (amount, offset: number) => {
      const sentenceStart =
        Math.max(
          message.lastIndexOf('.', offset),
          message.lastIndexOf('!', offset),
          message.lastIndexOf('?', offset),
        ) + 1;
      const prefix = normalizeSearchText(message.slice(sentenceStart, offset));
      if (!chargeCostContextPattern.test(prefix)) return amount;

      const placeholder = `KNOWNCHARGECOSTTOKEN${replacementIndex++}END`;
      replacements.set(placeholder, amount);
      return placeholder;
    }),
  );

  return {
    messages: maskedMessages,
    restore: (message) => {
      let restored = message;
      for (const [placeholder, amount] of replacements) {
        restored = restored.replaceAll(placeholder, amount);
      }
      return restored;
    },
  };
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

function firstCustomerText(history: HistoryMessage[]): string | null {
  for (const message of history) {
    if (message.direction !== 'in') continue;
    const text = [message.body, message.caption, message.transcript].find(
      (value) => value !== null && value.trim().length > 0,
    );
    if (text !== undefined) return text;
  }
  return null;
}

function mentionedModelIdsOutsideNegation(
  texts: string[],
  inventory: InventoryItem[],
): Set<string> {
  const mentioned = mentionedModelIds(texts, inventory);
  for (const text of texts) {
    const normalized = normalizeSearchText(text);
    for (const negation of normalized.matchAll(negatedModelMentionPattern)) {
      if (negation.index === undefined) continue;
      const followingText = normalized.slice(
        negation.index + negation[0].length,
      );
      const followingWords = [...followingText.matchAll(/[\p{L}\d]+/gu)].slice(
        0,
        3,
      );
      const lastFollowingWord = followingWords[followingWords.length - 1];
      if (lastFollowingWord?.index === undefined) continue;

      const negatedModels = mentionedModelIds(
        [
          followingText.slice(
            0,
            lastFollowingWord.index + lastFollowingWord[0].length,
          ),
        ],
        inventory,
      );
      for (const productId of negatedModels) mentioned.delete(productId);
    }
  }
  return mentioned;
}

function mostRecentSingleModelMention(
  history: HistoryMessage[],
  inventory: InventoryItem[],
): InventoryItem | null {
  for (const message of [...history].reverse()) {
    if (message.direction !== 'in') continue;
    const texts = [message.body, message.caption, message.transcript].filter(
      (text): text is string => text !== null,
    );
    const mentioned = mentionedModelIdsOutsideNegation(texts, inventory);
    if (mentioned.size !== 1) continue;

    const productId = mentioned.values().next().value;
    if (productId === undefined) continue;
    const product = inventory.find((item) => item.productId === productId);
    if (product === undefined) continue;
    const resolved = resolveModel(product.label, inventory, {
      includeOutOfStock: true,
    });
    if (resolved !== null && !('error' in resolved)) return resolved;
  }

  return null;
}

function greetingForFirstCustomerText(text: string | null): string {
  const normalized = normalizeSearchText(text ?? '');
  if (normalized.startsWith('bom dia')) return 'Bom dia';
  if (normalized.startsWith('boa tarde')) return 'Boa tarde';
  if (normalized.startsWith('boa noite')) return 'Boa noite';
  return 'Olá';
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
      if (hasV2Question(sentence)) {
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
    (['name', 'model', 'city'] as const).find(
      (slot) => !state[slot].known && !state[slot].settled,
    ) ?? null
  );
}

function qualificationQuestion(
  slot: NonNullable<ConversationState['nextAskSlot']>,
  state: ConversationState,
): string {
  if (slot === 'name') return 'Qual o seu nome?';
  if (slot === 'model') {
    return state.lineupShown || state.modelsShown.length > 0
      ? 'Qual você prefere?'
      : 'Posso te mandar os nossos modelos?';
  }
  return 'E você é de qual cidade?';
}

function modelsShownThisTurn(
  toolCalls: RecordedToolCall[],
  inventory: InventoryItem[],
): string[] {
  const models = new Set<string>();
  for (const call of toolCalls) {
    const result = call.result as { sent?: unknown; models?: unknown } | null;
    if (!result || typeof result.sent !== 'number' || result.sent <= 0) {
      continue;
    }
    if (call.name === 'send_lineup' && Array.isArray(result.models)) {
      for (const model of result.models) {
        if (typeof model === 'string') models.add(model);
      }
    } else if (call.name === 'send_product_photos') {
      const args = call.arguments as { model?: unknown } | null;
      if (typeof args?.model !== 'string') continue;
      const model = resolveModel(args.model, inventory);
      if (model && !('error' in model)) models.add(model.label);
    }
  }
  return [...models];
}

function lineupSentThisTurn(toolCalls: RecordedToolCall[]): boolean {
  return toolCalls.some((toolCall) => {
    return (
      toolCall.name === 'send_lineup' &&
      typeof toolCall.result === 'object' &&
      toolCall.result !== null &&
      !('error' in toolCall.result)
    );
  });
}

function lineupIntroSentThisTurn(toolCalls: RecordedToolCall[]): boolean {
  return toolCalls.some((toolCall) => {
    return (
      toolCall.name === 'send_lineup' &&
      typeof toolCall.result === 'object' &&
      toolCall.result !== null &&
      'intro' in toolCall.result &&
      toolCall.result.intro === true
    );
  });
}

function noPhotoLineupThisTurn(toolCalls: RecordedToolCall[]): boolean {
  return toolCalls.some((toolCall) => {
    if (
      toolCall.name !== 'send_lineup' ||
      typeof toolCall.result !== 'object' ||
      toolCall.result === null ||
      'error' in toolCall.result
    ) {
      return false;
    }
    return 'sent' in toolCall.result && toolCall.result.sent === 0;
  });
}

function naturalModelList(labels: string[]): string {
  if (labels.length < 2) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} e ${labels.at(-1)}`;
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

function applyV2Welcome(
  messages: string[],
  greeted: boolean,
  storeName: string,
  greeting: string,
): string[] {
  const welcome = `${greeting}, tudo bem? Seja bem-vindo à ${storeName}!`;

  const remaining = messages
    .map(stripLeadingGreeting)
    .filter((message) => message.length > 0);
  if (greeted) return remaining;
  if (remaining.length === 0) return [welcome];
  return remaining.length < 3
    ? [welcome, ...remaining]
    : [`${welcome} ${remaining[0]}`, ...remaining.slice(1)];
}

function hasV2Question(message: string): boolean {
  return hasQuestion(stripLeadingGreeting(message));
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

function maskProfileName(
  contact: ContactSnapshot,
  agentVersion: AgentVersion,
): ContactSnapshot {
  return agentVersion === 'v2' && contact.nameFromProfile
    ? { ...contact, name: null }
    : contact;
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
  const initialContactForAgent = maskProfileName(initialContact, agentVersion);
  let contact = initialContactForAgent;
  const agentEnvironment: AgentEnvironment = {
    ...env,
    async updateContact(update) {
      const updatedContact = await env.updateContact(update);
      return 'error' in updatedContact
        ? updatedContact
        : maskProfileName(updatedContact, agentVersion);
    },
  };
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
  const modelAtTurnStart =
    initialContactForAgent.modelInterest?.productId ?? null;
  const greeted = initialPrompt.state?.greeted ?? false;
  const firstCustomerMessage = firstCustomerText(history);
  const greeting = greetingForFirstCustomerText(firstCustomerMessage);
  const welcome = `${greeting}, tudo bem? Seja bem-vindo à ${config.store.name}!`;
  const askNameFirst =
    agentVersion === 'v2' &&
    !greeted &&
    initialContactForAgent.name === null &&
    !nameIntroductionPattern.test(firstCustomerMessage ?? '');
  const messages: ChatMessage[] = [
    { role: 'system' as const, content: systemPrompt },
    ...buildConversationMessages(history),
  ];
  const inputMessages = structuredClone(messages);
  const recordedToolCalls: RecordedToolCall[] = [];
  const availableTools = TOOL_DEFINITIONS;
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
  let forcedV2PriceMessage: string | null = null;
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
  const lastAiHistoryEntry = [...history.entries()]
    .reverse()
    .find(
      ([, message]) =>
        message.direction === 'out' &&
        message.senderKind === 'ai' &&
        message.body !== null,
    );
  const lastAiHistoryMessage = lastAiHistoryEntry?.[1].body ?? null;
  const lastAiHistoryIndex = lastAiHistoryEntry?.[0] ?? -1;
  const nameQuestionPending =
    lastAiHistoryMessage !== null &&
    /^qual o seu nome\?$/iu.test(lastAiHistoryMessage.trim());
  const priorCustomerTexts =
    nameQuestionPending && lastAiHistoryIndex >= 0
      ? history
          .slice(0, lastAiHistoryIndex)
          .flatMap((message) =>
            message.direction === 'in'
              ? [message.body, message.caption, message.transcript].filter(
                  (text): text is string => text !== null,
                )
              : [],
          )
      : [];
  const priceTriggerTexts = [...priorCustomerTexts, ...turnCustomerTexts];
  const normalizedPriceTriggerText = normalizeSearchText(
    priceTriggerTexts.join(' '),
  );
  const customerAskedForPrice = customerAskedPrice(priceTriggerTexts);
  const visitReplyKind =
    agentVersion === 'v2'
      ? visitReplyForTurn(lastAiHistoryMessage, turnCustomerTexts)
      : null;
  const photoRequestedThisTurn = photoRequestPattern.test(
    normalizeSearchText(turnCustomerTexts.join(' ')),
  );
  const normalizedLineupRequestText = normalizeSearchText(
    turnCustomerTexts.join(' '),
  );
  const lineupNeedsCountIntro =
    agentVersion === 'v2' &&
    (customerAskedForPrice || /\bcatalogo\b/u.test(normalizedPriceTriggerText));
  const lineupIntroSentence = lineupNeedsCountIntro
    ? (() => {
        const offerableModelCount = offerableInventory(inventory).length;
        return `Trabalhamos atualmente com ${offerableModelCount} ${
          offerableModelCount === 1 ? 'modelo' : 'modelos'
        }.`;
      })()
    : null;
  const lineupRequestedThisTurn =
    lineupRequestPattern.test(normalizedLineupRequestText) &&
    !lineupRefusalPattern.test(normalizedLineupRequestText);
  const executeRunnerTool = async (
    name: string,
    args: Record<string, unknown>,
  ) => {
    const call: ToolCall = {
      id: `runner-${recordedToolCalls.length}`,
      name,
      arguments: JSON.stringify(args),
    };
    const execution = await executeToolCall(
      call,
      agentEnvironment,
      config,
      inventory,
      contact,
      {
        askNameFirst,
        notNow: visitReplyKind !== null,
        shownModelLabels:
          agentVersion === 'v2'
            ? [
                ...(turnStartState?.modelsShown ?? []),
                ...modelsShownThisTurn(recordedToolCalls, inventory),
              ]
            : [],
        photoRequested: agentVersion === 'v2' && photoRequestedThisTurn,
        lineupShown:
          agentVersion === 'v2' &&
          ((turnStartState?.lineupShown ?? false) ||
            lineupSentThisTurn(recordedToolCalls)),
        lineupRequested:
          agentVersion === 'v2' &&
          lineupRequestedThisTurn &&
          !lineupSentThisTurn(recordedToolCalls),
        lineupIntro: lineupIntroSentence,
      },
    );
    recordedToolCalls.push({
      name,
      arguments: args,
      result: execution.result,
    });
    if (execution.contact) contact = execution.contact;
    if (execution.handoff) handoff = execution.handoff;
    if (execution.refreshInventory) inventory = await env.getInventory();
    return execution;
  };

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
          agentEnvironment,
          config,
          inventory,
          contact,
          {
            askNameFirst,
            notNow: visitReplyKind !== null,
            shownModelLabels:
              agentVersion === 'v2'
                ? [
                    ...(turnStartState?.modelsShown ?? []),
                    ...modelsShownThisTurn(recordedToolCalls, inventory),
                  ]
                : [],
            photoRequested: agentVersion === 'v2' && photoRequestedThisTurn,
            lineupShown:
              agentVersion === 'v2' &&
              ((turnStartState?.lineupShown ?? false) ||
                lineupSentThisTurn(recordedToolCalls)),
            lineupRequested:
              agentVersion === 'v2' &&
              lineupRequestedThisTurn &&
              !lineupSentThisTurn(recordedToolCalls),
            lineupIntro: lineupIntroSentence,
          },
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

    const selectedModel =
      decoded.slots.model_interest === null
        ? null
        : resolveModel(decoded.slots.model_interest, inventory, {
            includeOutOfStock: true,
          });
    const selectedModelItem =
      selectedModel !== null && !('error' in selectedModel)
        ? selectedModel
        : null;
    const selectedModelWasMentioned =
      selectedModelItem !== null &&
      customerMentionedModel(selectedModelItem, customerTexts, inventory);
    const modelMentionedInHistory =
      agentVersion === 'v2' && contact.modelInterest === null
        ? mostRecentSingleModelMention(history, inventory)
        : null;
    const modelKnownAfterSlots =
      contact.modelInterest !== null ||
      selectedModelWasMentioned ||
      modelMentionedInHistory !== null;
    const nameKnownAfterSlots =
      contact.name !== null ||
      contactField(decoded.slots.name, 80) !== undefined;
    const firstReplyNameCaseAfterSlots =
      agentVersion === 'v2' && !greeted && !nameKnownAfterSlots;
    const priceHandoffWillBeForced =
      agentVersion === 'v2' &&
      customerAskedForPrice &&
      modelKnownAfterSlots &&
      !firstReplyNameCaseAfterSlots &&
      visitReplyKind === null &&
      (handoff === null || !isDisqualifyingReason(handoff.reason));

    const slotName = decoded.slots.name;
    const knownChargeCosts = new Set(
      inventory.flatMap((item) =>
        item.chargeCostBrl === null ? [] : [item.chargeCostBrl],
      ),
    );
    const maskedChargeCost = maskKnownChargeCost(
      decoded.messages,
      agentVersion === 'v2' && error === null && !firstReplyNameCaseAfterSlots
        ? knownChargeCosts
        : new Set(),
    );
    const checkedWithMaskedChargeCost = checkReply(maskedChargeCost.messages, {
      can_state_prices: config.settings.can_state_prices,
      maxMessageChars: MAX_MESSAGE_CHARS,
      sellerFirstNames: config.sellerFirstNames,
      contactNames: [
        contact.name,
        ...(customerMentionedFirstName(slotName, customerTexts)
          ? [slotName]
          : []),
      ],
      ignoreTimeOfDayGreeting: agentVersion === 'v2',
      allowInstallments: agentVersion === 'v2',
    });
    const checked = {
      ...checkedWithMaskedChargeCost,
      messages: checkedWithMaskedChargeCost.messages.map(
        maskedChargeCost.restore,
      ),
      dropped: checkedWithMaskedChargeCost.dropped.map((message) => ({
        ...message,
        text: maskedChargeCost.restore(message.text),
      })),
    };
    const deterministicVisitReply =
      agentVersion === 'v2' &&
      visitReplyKind !== null &&
      !firstReplyNameCaseAfterSlots;
    const hardViolations = deterministicVisitReply
      ? []
      : checked.violations.filter(
          (code) =>
            !autoFixedReplyViolations.has(code) &&
            !(agentVersion === 'v2' && code === 'too_many_questions'),
        );
    const retryViolations = deterministicVisitReply
      ? []
      : checked.violations.filter(
          (code) =>
            !autoFixedReplyViolations.has(code) &&
            !(priceHandoffWillBeForced && code === 'too_many_questions'),
        );
    const autoFixedMessages = checked.messages;
    finalCheck = checked;
    if (
      hardViolations.length === 0 &&
      (retryViolations.length === 0 || replyAttempt >= 1 || isLastRound)
    ) {
      if (!deterministicVisitReply && checked.violations.length > 0) {
        violations.push({
          attempt: Math.min(replyAttempt + 1, 2) as 1 | 2,
          codes: checked.violations,
        });
      }
      finalMessages = autoFixedMessages;
      const planCorrection =
        agentVersion === 'v2' &&
        !deterministicVisitReply &&
        !planRetried &&
        !isLastRound &&
        !priceHandoffWillBeForced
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
        missing_question:
          'termine com a próxima pergunta de qualificação, se ainda houver uma',
        premature_handoff:
          'só chame handoff qualified quando nome, modelo e cidade estiverem completos',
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
      priceFallback = agentVersion === 'v1';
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
      const updatedContact = await agentEnvironment.updateContact(update);
      result = updatedContact;
      if (!('error' in updatedContact)) contact = updatedContact;
    }
    recordedToolCalls.push({ name: 'slots', arguments: slots, result });
  }

  const firstReplyNameCase =
    agentVersion === 'v2' && !greeted && contact.name === null;
  if (
    agentVersion === 'v2' &&
    error === null &&
    !firstReplyNameCase &&
    contact.modelInterest === null
  ) {
    const mentionedModel = mostRecentSingleModelMention(history, inventory);
    if (mentionedModel !== null) {
      const updatedContact = await agentEnvironment.updateContact({
        modelInterestProductId: mentionedModel.productId,
      });
      recordedToolCalls.push({
        name: 'model_from_text',
        arguments: { model: mentionedModel.label },
        result: updatedContact,
      });
      if (!('error' in updatedContact)) contact = updatedContact;
    }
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
  const lineupTriggerText = normalizedPriceTriggerText;
  const cityWasSetOutsideVisitCities =
    initialContactForAgent.city === null &&
    contact.city !== null &&
    !config.settings.visit_cities.some(
      (city) =>
        normalizeSearchText(city) === normalizeSearchText(contact.city!),
    );
  const alreadyShown =
    (turnStartState?.lineupShown ?? false) ||
    (finalState?.modelsShown.length ?? 0) > 0;
  const lineupDue =
    agentVersion === 'v2' &&
    error === null &&
    !firstReplyNameCase &&
    contact.name !== null &&
    contact.modelInterest === null &&
    finalState !== null &&
    visitReplyKind === null &&
    !isDisqualifyingReason(handoff?.reason) &&
    (alreadyShown
      ? lineupRequestedThisTurn
      : !lineupExclusionPattern.test(lineupTriggerText) &&
        !cityWasSetOutsideVisitCities &&
        (lineupTriggerPattern.test(lineupTriggerText) ||
          (lastAiHistoryMessage !== null &&
            lineupPermissionPattern.test(lastAiHistoryMessage.trim()) &&
            affirmativeReply(turnCustomerTexts))));
  if (lineupDue && !lineupSentThisTurn(recordedToolCalls)) {
    await executeRunnerTool('send_lineup', {});
    finalMessages = filterMessagesBySentence(
      finalMessages,
      (sentence) =>
        hasV2Question(sentence) || /^esse [eé] o\b/iu.test(sentence.trim()),
    ).messages;
    if (!modelPreferenceMessagePattern.test(finalMessages.at(-1) ?? '')) {
      finalMessages.push('Qual você prefere?');
    }
  }

  const chosenModel =
    contact.modelInterest === null
      ? null
      : (inventory.find(
          (item) => item.productId === contact.modelInterest?.productId,
        ) ?? null);
  const chosenModelWasShown =
    chosenModel !== null &&
    finalState?.modelsShown.some(
      (label) =>
        normalizeSearchText(label) === normalizeSearchText(chosenModel.label),
    );
  const chosenModelPhotoWasSent =
    chosenModel !== null &&
    modelsShownThisTurn(recordedToolCalls, inventory).some(
      (label) =>
        normalizeSearchText(label) === normalizeSearchText(chosenModel.label),
    );
  if (
    agentVersion === 'v2' &&
    error === null &&
    !firstReplyNameCase &&
    visitReplyKind === null &&
    !isDisqualifyingReason(handoff?.reason) &&
    chosenModel !== null &&
    chosenModel.productId !== modelAtTurnStart &&
    !chosenModelWasShown &&
    !chosenModelPhotoWasSent
  ) {
    await executeRunnerTool('send_product_photos', {
      model: chosenModel.label,
      color: null,
      max: 1,
    });
  }

  const hasUnsettledSlot =
    finalState !== null &&
    (['name', 'model', 'city'] as const).some(
      (candidate) =>
        !finalState[candidate].known && !finalState[candidate].settled,
    );
  const contactQualified =
    agentVersion === 'v2'
      ? isQualificationCompleteV2(contact, finalState!.city.asked)
      : isQualificationComplete(contact);
  const qualificationComplete = error === null && contactQualified;
  const visitReplyActive =
    agentVersion === 'v2' &&
    error === null &&
    !firstReplyNameCase &&
    visitReplyKind !== null;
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

  const prematureTransferText =
    agentVersion === 'v2' &&
    !visitReplyActive &&
    !invalidReplyFallback &&
    finalCheck?.mentionsTransfer === true &&
    handoff === null &&
    hasUnsettledSlot &&
    !customerAskedForPerson(turnCustomerTexts);
  if (prematureTransferText) recordPrematureHandoffViolation();

  if (visitReplyActive && visitReplyKind === 'affirmative') {
    handoff = {
      reason: 'qualified',
      qualificationComplete: true,
      question: null,
      source: 'forced_visit',
    };
    finalMessages = ['Qual horário você prefere?'];
  } else if (visitReplyActive && visitReplyKind === 'negative') {
    handoff = null;
    finalMessages = [
      'Sem problema! Pode vir quando quiser, dentro do nosso horário.',
    ];
    if (!contactQualified) {
      const missingSlot =
        missingQuestionSlot(finalState!) ?? nextQualificationSlot(finalState!);
      const nextQuestion =
        contact.modelInterest === null
          ? 'Posso te mandar os nossos modelos?'
          : missingSlot === null
            ? 'E você é de qual cidade?'
            : qualificationQuestion(missingSlot, finalState!);
      finalMessages.push(nextQuestion);
    }
  } else if (invalidReplyFallback) {
    handoff = {
      reason: 'cannot_answer',
      qualificationComplete: contactQualified,
      question: null,
      source: 'forced_invalid_reply',
    };
  } else if (!prematureTransferText && finalCheck?.mentionsTransfer) {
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
    handoff?.reason === 'qualified' &&
    handoff.source !== 'forced_visit'
  ) {
    handoff = null;
    if (finalPlan?.goal_now === 'handoff') {
      finalPlan = { ...finalPlan, goal_now: 'qualify' };
    }
  }

  const shouldForcePriceHandoff =
    agentVersion === 'v2' &&
    error === null &&
    !firstReplyNameCase &&
    !visitReplyActive &&
    customerAskedForPrice &&
    contact.modelInterest !== null;
  if (
    agentVersion === 'v2' &&
    handoff?.reason === 'price_question' &&
    !shouldForcePriceHandoff
  ) {
    handoff = null;
  }
  if (
    shouldForcePriceHandoff &&
    (handoff === null || !isDisqualifyingReason(handoff.reason))
  ) {
    handoff = {
      reason: 'price_question',
      qualificationComplete: contactQualified,
      question: null,
      source: 'forced_price',
    };
    const filtered = filterMessagesBySentence(
      finalMessages,
      (sentence) => hasV2Question(sentence) || mentionsTransferText(sentence),
    );
    finalMessages = filtered.messages;
    if (contact.name === null) {
      finalMessages = [];
      forcedV2PriceMessage =
        'Vou te passar para um vendedor te falar melhor sobre preço e condições de pagamento. Consegue só passar o seu nome para eu passar para ele, por favor?';
    } else {
      forcedV2PriceMessage =
        'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?';
    }
  }

  const askedUsageBefore = history.some(
    (message) =>
      message.direction === 'out' &&
      message.senderKind === 'ai' &&
      message.body !== null &&
      usageQuestionPattern.test(message.body),
  );
  if (
    agentVersion === 'v2' &&
    qualificationComplete &&
    !firstReplyNameCase &&
    handoff === null &&
    (config.settings.handoff_on_qualified || !askedUsageBefore)
  ) {
    const filtered = filterMessagesBySentence(
      finalMessages,
      (sentence) =>
        hasV2Question(sentence) && !usageQuestionPattern.test(sentence),
    );
    finalMessages = filtered.messages;
    if (!finalMessages.some((message) => usageQuestionPattern.test(message))) {
      if (finalMessages.length < 3) {
        finalMessages.push('Pra que você mais usaria a moto?');
      } else {
        finalMessages[finalMessages.length - 1] =
          `${finalMessages.at(-1)} Pra que você mais usaria a moto?`;
      }
    }
    if (config.settings.handoff_on_qualified) {
      handoff = {
        reason: 'qualified',
        qualificationComplete: true,
        question: null,
        source: 'forced_qualified',
      };
    }
  }

  if (
    agentVersion === 'v1' &&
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

  if (handoff?.reason === 'qualified' && handoff.source !== 'forced_visit') {
    handoff = { ...handoff, qualificationComplete: contactQualified };
  }

  if (handoff) {
    if (handoff.source !== 'forced_visit') {
      handoff = handoffQuestionForTurn(handoff, turnCustomerTexts);
      if (isDisqualifyingReason(handoff.reason)) finalMessages = [];
      else if (agentVersion === 'v2' && handoff.reason !== 'workshop') {
        const filtered = filterMessagesBySentence(
          finalMessages,
          (sentence) =>
            hasV2Question(sentence) &&
            !(
              handoff?.reason === 'qualified' &&
              usageQuestionPattern.test(sentence)
            ),
        );
        finalMessages = filtered.messages;
      }
    }
  }

  if (
    agentVersion === 'v2' &&
    error === null &&
    !isDisqualifyingReason(handoff?.reason) &&
    noPhotoLineupThisTurn(recordedToolCalls)
  ) {
    finalMessages = filterMessagesBySentence(finalMessages, (sentence) =>
      lineupCountSentencePattern.test(sentence.trim()),
    ).messages;
    const models = offerableInventory(inventory);
    if (models.length > 0) {
      const modelCount = models.length;
      const count = `Trabalhamos atualmente com ${modelCount} ${
        modelCount === 1 ? 'modelo' : 'modelos'
      }`;
      const sentence = `${count}: ${naturalModelList(
        models.map(({ label }) => label),
      )}.`;
      const preferenceIndex = finalMessages.findIndex((message) =>
        modelPreferenceMessagePattern.test(message.trim()),
      );
      if (preferenceIndex < 0) finalMessages.push(sentence);
      else finalMessages.splice(preferenceIndex, 0, sentence);
    }
  }

  if (
    agentVersion === 'v2' &&
    error === null &&
    !visitReplyActive &&
    (handoff === null || !isDisqualifyingReason(handoff.reason))
  ) {
    finalMessages = applyV2Welcome(
      finalMessages,
      greeted,
      config.store.name,
      greeting,
    );
  }

  if (firstReplyNameCase && error === null) {
    if (handoff !== null && !isDisqualifyingReason(handoff.reason)) {
      handoff = null;
    }
    if (handoff === null) {
      finalMessages = [welcome, 'Qual o seu nome?'];
    }
  }

  if (forcedV2PriceMessage !== null) {
    if (contact.name === null) {
      finalMessages = [forcedV2PriceMessage];
    } else if (finalMessages.length < 3) {
      finalMessages.push(forcedV2PriceMessage);
    } else {
      finalMessages[finalMessages.length - 1] =
        `${finalMessages.at(-1)} ${forcedV2PriceMessage}`;
    }
  }

  if (
    agentVersion === 'v2' &&
    error === null &&
    handoff === null &&
    !visitReplyActive &&
    !firstReplyNameCase &&
    cityWasSetOutsideVisitCities &&
    finalState !== null
  ) {
    const deliveryMessage =
      'Vendemos para todo o estado de Goiás, com entrega a combinar.';
    const hasExactDeliveryMessage = finalMessages
      .flatMap((message) => splitSentences(message))
      .some(
        (sentence) =>
          normalizeSearchText(sentence) ===
          normalizeSearchText(deliveryMessage),
      );
    if (!hasExactDeliveryMessage) {
      finalMessages = filterMessagesBySentence(finalMessages, (sentence) =>
        normalizeSearchText(sentence).includes('todo o estado de goias'),
      ).messages;
      if (/seja bem-vindo/iu.test(finalMessages[0] ?? '')) {
        finalMessages.splice(1, 0, deliveryMessage);
      } else {
        finalMessages.unshift(deliveryMessage);
      }
    }
    const stateForCityReply = {
      ...finalState,
      lineupShown:
        finalState.lineupShown || lineupSentThisTurn(recordedToolCalls),
      modelsShown: [
        ...new Set([
          ...finalState.modelsShown,
          ...modelsShownThisTurn(recordedToolCalls, inventory),
        ]),
      ],
    };
    const nameWasAskedLastTurn =
      lastAiHistoryMessage === null
        ? stateForCityReply.name.ignoredLastTurn ||
          (turnStartState?.name.ignoredLastTurn ?? false)
        : nameQuestionPattern.test(normalizeSearchText(lastAiHistoryMessage));
    const fallbackQuestion = nameWasAskedLastTurn
      ? !stateForCityReply.model.known
        ? qualificationQuestion('model', stateForCityReply)
        : !stateForCityReply.city.known
          ? qualificationQuestion('city', stateForCityReply)
          : null
      : contact.modelInterest === null &&
          !stateForCityReply.lineupShown &&
          stateForCityReply.modelsShown.length === 0
        ? 'Posso te mandar os nossos modelos?'
        : (() => {
            const slot =
              missingQuestionSlot(stateForCityReply) ??
              nextQualificationSlot(stateForCityReply);
            return slot === null
              ? null
              : qualificationQuestion(slot, stateForCityReply);
          })();
    const askName = !stateForCityReply.name.known && !nameWasAskedLastTurn;
    const existingQuestion = finalMessages
      .flatMap((message) => splitSentences(message))
      .find(
        (sentence) =>
          hasV2Question(sentence) &&
          !(
            nameWasAskedLastTurn &&
            nameQuestionPattern.test(normalizeSearchText(sentence))
          ),
      );
    const questionToKeep = askName
      ? qualificationQuestion('name', stateForCityReply)
      : (existingQuestion ?? fallbackQuestion);
    finalMessages = filterMessagesBySentence(
      finalMessages,
      (sentence) =>
        hasV2Question(sentence) ||
        (!stateForCityReply.name.known &&
          modelPreferenceMessagePattern.test(sentence.trim())),
    ).messages;
    if (questionToKeep !== null) {
      finalMessages.push(questionToKeep);
    }
    if (finalMessages.length > 3) {
      const firstMessage = finalMessages[0] ?? '';
      const welcomeMessage = /seja bem-vindo/iu.test(firstMessage)
        ? filterMessagesBySentence([firstMessage], (sentence) =>
            normalizeSearchText(sentence).includes('todo o estado de goias'),
          ).messages[0]
        : undefined;
      finalMessages = [
        ...(welcomeMessage === undefined ? [] : [welcomeMessage]),
        deliveryMessage,
        ...(questionToKeep === null ? [] : [questionToKeep]),
      ];
    }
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
    const silentQualified =
      agentVersion === 'v2' &&
      (handoff.reason === 'qualified' || handoff.reason === 'price_question');
    const closingMessage = silentQualified
      ? null
      : handoffClosingMessage(handoff.reason, storeIsOpen(config, now));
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
            hasV2Question(sentence) &&
            stockAvailabilityQuestionPattern.test(sentence),
        );
        if (filtered.removed) {
          finalMessages = filtered.messages;
          recordExtraQuestions();
        }
      }
      const stateForMissingQuestion =
        finalState === null
          ? null
          : {
              ...finalState,
              lineupShown:
                finalState.lineupShown || lineupSentThisTurn(recordedToolCalls),
              modelsShown: [
                ...new Set([
                  ...finalState.modelsShown,
                  ...modelsShownThisTurn(recordedToolCalls, inventory),
                ]),
              ],
            };
      const slot = stateForMissingQuestion
        ? missingQuestionSlot(stateForMissingQuestion)
        : null;
      if (
        error === null &&
        !finalMessages.some(hasV2Question) &&
        hasUnsettledSlot &&
        slot !== null &&
        stateForMissingQuestion !== null &&
        !modelPreferenceMessagePattern.test(finalMessages.at(-1) ?? '')
      ) {
        const question = qualificationQuestion(slot, stateForMissingQuestion);
        if (finalMessages.length < 3) {
          finalMessages.push(question);
        } else {
          finalMessages[finalMessages.length - 1] =
            `${finalMessages.at(-1)} ${question}`;
        }
        if (finalPlan !== null) {
          finalPlan = {
            ...finalPlan,
            ask_slot: slot,
            ask_style:
              stateForMissingQuestion[slot].asked === 0 ? 'first' : 'rephrase',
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
          count + splitSentences(message).filter(hasV2Question).length,
        0,
      );
      if (questionCount > 1) {
        let questionIndex = 0;
        const lastQuestionIndex = questionCount - 1;
        const filtered = filterMessagesBySentence(finalMessages, (sentence) => {
          if (!hasV2Question(sentence)) return false;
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
  }

  if (agentVersion === 'v2' && lineupIntroSentThisTurn(recordedToolCalls)) {
    const hasOtherModelPreferenceSentence = finalMessages.some((message) =>
      splitSentences(message).some(
        (sentence) =>
          !lineupCountSentencePattern.test(sentence.trim()) &&
          modelPreferenceMessagePattern.test(sentence.trim()),
      ),
    );
    const hasOtherQuestion = finalMessages.some((message) =>
      splitSentences(message).some(
        (sentence) =>
          !lineupCountSentencePattern.test(sentence.trim()) &&
          hasV2Question(sentence),
      ),
    );
    finalMessages = finalMessages.flatMap((message) => {
      const sentences = splitSentences(message);
      let changed = false;
      const keptSentences = sentences.flatMap((sentence) => {
        if (!lineupCountSentencePattern.test(sentence.trim())) {
          return [sentence];
        }
        changed = true;
        if (
          (sentence.includes('?') ||
            modelPreferenceMessagePattern.test(sentence.trim())) &&
          handoff === null &&
          !hasOtherModelPreferenceSentence &&
          !hasOtherQuestion
        ) {
          return ['Qual você prefere?'];
        }
        return [];
      });
      if (!changed) return [message];
      return keptSentences.length === 0 ? [] : [keptSentences.join(' ')];
    });
  }

  if (agentVersion === 'v2' && !lineupSentThisTurn(recordedToolCalls)) {
    finalMessages = filterMessagesBySentence(finalMessages, (sentence) =>
      /^trabalhamos atualmente com \d+ modelos?\.?$/iu.test(sentence.trim()),
    ).messages;
  }

  if (
    finalPlan !== null &&
    finalPlan.ask_slot !== null &&
    !finalMessages.some((message) =>
      agentVersion === 'v2' ? hasV2Question(message) : hasQuestion(message),
    )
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
