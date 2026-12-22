import type { InventoryItem } from './config-snapshot.js';
import { MAX_MESSAGE_CHARS } from './constants.js';
import { mentionedModelIds } from './slots.js';

export type ReplyViolation =
  | 'too_many_messages'
  | 'too_many_questions'
  | 'extra_questions'
  | 'grouped_models'
  | 'redirected_question'
  | 'missing_descriptions'
  | 'missing_question'
  | 'out_of_stock_offer'
  | 'premature_handoff'
  | 'unchosen_model'
  | 'waiting_phrase'
  | 'price'
  | 'financing'
  | 'loan'
  | 'seller_name'
  | 'empty';
export type ReplyViolationCode = ReplyViolation;

export type DroppedMessage = {
  text: string;
  reason:
    | 'waiting_phrase'
    | 'price'
    | 'financing'
    | 'loan'
    | 'seller_name'
    | 'transfer'
    | 'empty';
};

export type ReplyCheckOptions = {
  can_state_prices: boolean;
  maxMessageChars?: number;
  sellerFirstNames: string[];
  contactNames: (string | null)[];
  inventory?: InventoryItem[];
  unchosenModel?: boolean;
};

export type ReplyCheckResult = {
  messages: string[];
  violations: ReplyViolationCode[];
  dropped: DroppedMessage[];
  mentionsTransfer: boolean;
};

const comparativeWordGroup = String.raw`barat|car[oa]s?\b|econ|rap|lent|fort|potent|leve|pesad|autonom|alcance|dur|rend|eficien`;
const pricePattern = new RegExp(
  [
    String.raw`R\$\s?\d`,
    String.raw`(?<!\d)\d{1,3}(?:[.,]\d{3})+(?:,\d{2})?\s?reais(?![\p{L}\d])`,
    String.raw`(?<![\d.,])\d+(?:,\d{1,2})?\s?(?:mil\s+)?reais(?![\p{L}\d])`,
    String.raw`\b\d{1,2}\s?x\b(?!\s*(?:mais|menos)\s+(?:${comparativeWordGroup}))`,
    String.raw`\b\d{1,2}\s+vezes\s+no\s+cart[aã]o\b`,
    String.raw`\b\d{1,2}\s+vezes\b(?!\s+(?:por|ao|na|no)\b|\s+(?:mais|menos)\s+(?:${comparativeWordGroup}))`,
    String.raw`\b\d{1,2}\s+parcelas\b`,
    String.raw`\b\d+(?:[.,]\d+)?\s?mil\b(?!\s*(?:w\b|watts?|km|quil[oô]metros?|kg|mah|rpm))`,
  ].join('|'),
  'iu',
);
const waitingPhrasePattern =
  /\b(?:um|so um)\s+(?:momento|instante|minutinho)\b|\bja\s+(?:te\s+)?(?:retorno|volto|respondo|falo|chamo de volta)\b|\baguarde\b|\bvou verificar(?: e ja te (?:retorno|falo))?\b/i;
const transferPatterns = [
  /\b(vou|vamos|irei|iremos)\s+(te\s+|lhe\s+)?(passar|transferir|encaminhar)\s+(você\s+|voce\s+|o senhor\s+|a senhora\s+|a conversa\s+|seu contato\s+|seu atendimento\s+|o seu contato\s+|o seu atendimento\s+)?(para|pro|pra)\s+((um|uma)\s+(de|dos|das)\s+)?((um|uma)\s+)?((o|a|os|as)\s+)?((nosso|nossa|nossos|nossas)\s+)?(vendedor(es)?|vendedoras?|consultor(es)?|consultoras?|atendentes?|equipe|time|especialistas?|setor de vendas|vendas)\b/i,
  /\b(((um|uma)\s+(de|dos|das)\s+)((os|as)\s+)?((nossos|nossas)\s+)?|(um|uma|o|a|os|as|nosso|nossa|nossos|nossas)\s+)(vendedor(es)?|vendedoras?|consultor(es)?|consultoras?|atendentes?|especialistas?)\s+(já\s+|ja\s+)?(vai|vão|vao|irá|ira|irão|irao)\s+(te\s+|lhe\s+)?(chamar|atender|falar|entrar em contato|continuar|assumir)\b/i,
  /\b(estou|vou|vamos|irei|iremos)\s+(te\s+|lhe\s+)?((j[aá]|agora|tamb[eé]m|mesmo)\s+){0,2}(passar|transferir|encaminhar)\s+(você|voce|seu contato|a conversa|seu atendimento)\s+(para|pro|pra)\b/i,
  /\b(estou|vou|vamos|irei|iremos)\s+(te\s+|lhe\s+)?((j[aá]|agora|tamb[eé]m|mesmo)\s+){0,2}(passar|transferir|encaminhar|passando|transferindo|encaminhando)\b[^.!?]{0,80}\b(para|pro|pra)\s+((um|uma)\s+(de|dos|das)\s+)?((um|uma)\s+)?((o|a|os|as)\s+)?((nosso|nossa|nossos|nossas)\s+)?(vendedor(es)?|vendedoras?|consultor(es)?|consultoras?|atendentes?|equipe|time|especialistas?|setor de vendas|vendas)\b/i,
];
const courtesyGreetingPattern = /^\s*(?:ol[aá]|oi)[,!]?\s+tudo\s+bem\s*\?/iu;
const leadingGreetingPattern =
  /^\s*(?:ol[aá]|oi)(?![\p{L}\p{N}_])[,!.]?\s*(?:tudo\s+bem\s*\?\s*)?(?:seja\s+bem-vind[oa]s?\s+(?:à|a|ao|na|no)\s+[^!.?\n]*[!.]\s*)?/iu;
export const groupedModelSpecPattern =
  /\d|\b(autonomia|carga|bateria|chuva|velocidade|potencia|aguenta|aguentam|motor|tem|fazem|ambos|os dois|todos)\b/u;
const unchosenModelSpecPattern =
  /\d+\s?(v|ah|km|kg|w)\b|\bbateria\b|\bautonomia\b/u;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function containsWholeWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, 'u').test(
    text,
  );
}

export function customerMentionedFirstName(
  name: string | null,
  customerTexts: string[],
): boolean {
  const firstName = normalizeText(name?.trim().split(/\s+/u)[0] ?? '');
  if (!firstName) return false;
  return customerTexts.some((text) =>
    containsWholeWord(normalizeText(text), firstName),
  );
}

export function mentionsTransferText(text: string): boolean {
  return transferPatterns.some((pattern) => pattern.test(text));
}

export function hasPriceMention(text: string): boolean {
  return pricePattern.test(text);
}

export function hasQuestion(message: string): boolean {
  return message.replace(courtesyGreetingPattern, '').includes('?');
}

export function splitSentences(message: string): string[] {
  return message
    .split(/(?<=[.!?])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function stripLeadingGreeting(message: string): string {
  const match = message.match(leadingGreetingPattern);
  if (!match) return message;

  const remainder = message.slice(match[0].length).trim();
  return remainder
    ? `${remainder.charAt(0).toLocaleUpperCase('pt-BR')}${remainder.slice(1)}`
    : '';
}

function stripMarkdown(message: string): string {
  return message
    .replace(/\*\*|__/g, '')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .trim();
}

function stripEmojis(message: string): string {
  return message
    .replace(/[#*0-9]\uFE0F?\u20E3/gu, '')
    .replace(
      /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\uFE0F\u200D]/gu,
      '',
    );
}

function splitMessage(message: string, limit: number): string[] {
  const trimmed = message.trim();
  if (trimmed.length <= limit) return trimmed ? [trimmed] : [];

  const prefix = trimmed.slice(0, limit + 1);
  const sentenceEnds = [...prefix.matchAll(/[.!?](?=\s)/g)];
  const sentenceEnd = sentenceEnds.at(-1)?.index;
  const lastSpace = prefix.lastIndexOf(' ');
  const splitAt =
    sentenceEnd !== undefined && sentenceEnd > 0
      ? sentenceEnd + 1
      : lastSpace > 0
        ? lastSpace
        : limit;
  const left = trimmed.slice(0, splitAt).trim();
  const right = trimmed.slice(splitAt).trim();

  if (!left || !right) {
    return [
      trimmed.slice(0, limit),
      ...splitMessage(trimmed.slice(limit), limit),
    ];
  }
  return [left, ...splitMessage(right, limit)];
}

function sentenceHasUnnegatedFinancing(text: string): boolean {
  return normalizeText(text)
    .split(/[.!?;]+|\bmas\b|\bporem\b/u)
    .some((clause) => {
      const financingMentions = [...clause.matchAll(/\bfinanc\w*/gu)];
      return financingMentions.some((mention) => {
        const mentionIndex = mention.index ?? 0;
        const negations = [
          ...clause.slice(0, mentionIndex).matchAll(/\bnao\b/gu),
        ];
        const lastNegation = negations.at(-1);
        if (!lastNegation) return true;

        const negationEnd = (lastNegation.index ?? 0) + lastNegation[0].length;
        const interveningVerbs =
          clause
            .slice(negationEnd, mentionIndex)
            .match(/\b\p{L}+(?:amos|emos|imos)\b/gu) ?? [];
        return interveningVerbs.length > 1;
      });
    });
}

function mentionsSellerName(
  text: string,
  sellerFirstNames: string[],
  contactNames: (string | null)[],
): boolean {
  const normalized = normalizeText(text);
  const ownFirstNames = contactNames.map((contactName) =>
    normalizeText(contactName?.trim().split(/\s+/u)[0] ?? ''),
  );

  return sellerFirstNames.some((sellerName) => {
    const name = normalizeText(sellerName.trim().split(/\s+/u)[0] ?? '');
    if (name.length < 3 || ownFirstNames.includes(name)) return false;
    return containsWholeWord(normalized, name);
  });
}

function contentViolation(
  text: string,
  options: ReplyCheckOptions,
): Exclude<DroppedMessage['reason'], 'transfer'> | null {
  if (!text) return 'empty';
  const normalized = normalizeText(text);
  if (waitingPhrasePattern.test(normalized)) return 'waiting_phrase';
  if (!options.can_state_prices && hasPriceMention(text)) return 'price';
  if (sentenceHasUnnegatedFinancing(text)) return 'financing';
  if (/\b(consignado|emprestimo|credito pessoal)\b/u.test(normalized)) {
    return 'loan';
  }
  if (
    mentionsSellerName(text, options.sellerFirstNames, options.contactNames)
  ) {
    return 'seller_name';
  }
  return null;
}

function appendViolation(
  violations: ReplyViolationCode[],
  code: ReplyViolationCode,
) {
  if (!violations.includes(code)) violations.push(code);
}

export function checkReply(
  messages: string[],
  options: ReplyCheckOptions,
): ReplyCheckResult {
  const dropped: DroppedMessage[] = [];
  const kept: string[] = [];
  const violations: ReplyViolationCode[] = [];
  let mentionsTransfer = false;

  for (const rawMessage of messages) {
    const text = stripEmojis(stripMarkdown(rawMessage)).trim();
    const violation = contentViolation(text, options);
    if (mentionsTransferText(text)) mentionsTransfer = true;

    if (violation) {
      appendViolation(violations, violation);
      dropped.push({ text, reason: violation });
      continue;
    }
    if (mentionsTransferText(text)) {
      dropped.push({ text, reason: 'transfer' });
      continue;
    }
    kept.push(text);
  }

  const maxMessageChars = options.maxMessageChars ?? MAX_MESSAGE_CHARS;
  const processed = kept.flatMap((message) =>
    splitMessage(message, maxMessageChars),
  );
  if (processed.length > 3) {
    appendViolation(violations, 'too_many_messages');
  }
  const questionCount = processed.reduce(
    (count, message) =>
      count + splitSentences(message).filter(hasQuestion).length,
    0,
  );
  if (questionCount > 1) {
    appendViolation(violations, 'too_many_questions');
  }

  const inventory = options.inventory;
  if (inventory !== undefined) {
    const groupedModels = processed.some((message) =>
      splitSentences(message).some((sentence) => {
        if (!groupedModelSpecPattern.test(normalizeText(sentence))) {
          return false;
        }
        return mentionedModelIds([sentence], inventory).size >= 2;
      }),
    );
    if (groupedModels) appendViolation(violations, 'grouped_models');

    if (options.unchosenModel) {
      const mentionedProductIds = mentionedModelIds(processed, inventory);
      if (
        mentionedProductIds.size <= 1 &&
        processed.some((message) =>
          unchosenModelSpecPattern.test(normalizeText(message)),
        )
      ) {
        appendViolation(violations, 'unchosen_model');
      }
    }
  }

  return { messages: processed, violations, dropped, mentionsTransfer };
}
