export type DroppedMessage = {
  text: string;
  reason: 'financing' | 'filler' | 'price' | 'transfer' | 'empty';
};

export type PostProcessConfig = {
  can_state_prices: boolean;
  emojis_enabled: boolean;
  max_message_chars: number;
};

export type PostProcessResult = {
  messages: string[];
  dropped: DroppedMessage[];
  mentionsTransfer: boolean;
  priceBlocked: boolean;
};

const financingPattern = /financ/i;
const fillerPattern =
  /^(um|só um) (momento|instante|minutinho)|já (te )?(retorno|volto)|aguarde( um)?( momento)?|vou verificar e (já )?te (retorno|falo)/i;
const pricePattern =
  /R\$\s?\d|(?<!\d)\d{1,3}(?:[.,]\d{3})+(?:,\d{2})?\s?reais(?![\p{L}\d])|(?<![\d.,])\d+(?:,\d{1,2})?\s?(?:mil\s+)?reais(?![\p{L}\d])/iu;
const transferPatterns = [
  /\b(vou|vamos|irei|iremos)\s+(te\s+|lhe\s+)?(passar|transferir|encaminhar)\s+(você\s+|voce\s+|o senhor\s+|a senhora\s+|a conversa\s+|seu contato\s+|seu atendimento\s+|o seu contato\s+|o seu atendimento\s+)?(para|pro|pra)\s+(o\s+|a\s+|um\s+|uma\s+|nosso\s+|nossa\s+)?(vendedor|vendedora|consultor|consultora|atendente|equipe|time|especialista|setor de vendas|vendas)\b/i,
  /\b(um|uma|o|a|nosso|nossa)\s+(vendedor|vendedora|consultor|consultora|atendente|especialista)\s+(já\s+|ja\s+)?(vai|irá|ira)\s+(te\s+|lhe\s+)?(chamar|atender|falar|entrar em contato|continuar|assumir)\b/i,
  /\b(passar|transferir|encaminhar)\s+(você|voce|seu contato|a conversa|seu atendimento)\s+(para|pro|pra)\b/i,
];

export function mentionsTransferText(text: string): boolean {
  return transferPatterns.some((pattern) => pattern.test(text));
}

function stripMarkdown(message: string): string {
  return message
    .replace(/\*\*|__/g, '')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .trim();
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

function splitAndCap(messages: string[], limit: number): string[] {
  const split = messages.flatMap((message) => splitMessage(message, limit));
  if (split.length <= 4) return split;

  const overflow = split.slice(3).join(' ');
  return [...split.slice(0, 3), ...splitMessage(overflow, limit).slice(0, 1)];
}

export function postProcess(
  messages: string[],
  config: PostProcessConfig,
): PostProcessResult {
  const dropped: DroppedMessage[] = [];
  const kept: string[] = [];

  for (const rawMessage of messages) {
    let text = stripMarkdown(rawMessage);
    if (!config.emojis_enabled) {
      text = text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
    }

    if (!text) {
      dropped.push({ text, reason: 'empty' });
      continue;
    }
    if (financingPattern.test(text)) {
      dropped.push({ text, reason: 'financing' });
      continue;
    }
    if (text.length <= 80 && fillerPattern.test(text)) {
      dropped.push({ text, reason: 'filler' });
      continue;
    }
    if (!config.can_state_prices && pricePattern.test(text)) {
      dropped.push({ text, reason: 'price' });
      continue;
    }
    if (mentionsTransferText(text)) {
      dropped.push({ text, reason: 'transfer' });
      continue;
    }
    kept.push(text);
  }

  const processed = splitAndCap(kept, config.max_message_chars);

  return {
    messages: processed,
    dropped,
    mentionsTransfer: dropped.some((item) => mentionsTransferText(item.text)),
    priceBlocked: dropped.some((item) => item.reason === 'price'),
  };
}
