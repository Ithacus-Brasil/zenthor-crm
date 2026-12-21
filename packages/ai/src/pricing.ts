import type { TokenUsage } from './provider.js';

export const PRICE_TABLE_VERSION = '2026-12-13';
// USD per 1M tokens / per audio minute. Source: OpenAI public pricing page; re-check before go-live.
export const PRICES = {
  'gpt-4.1-mini': {
    kind: 'tokens',
    input: 0.4,
    cachedInput: 0.1,
    output: 1.6,
  },
  'gpt-4.1': {
    kind: 'tokens',
    input: 2.0,
    cachedInput: 0.5,
    output: 8.0,
  },
  'gpt-5-mini': {
    kind: 'tokens',
    input: 0.25,
    cachedInput: 0.025,
    output: 2.0,
  },
  'gpt-6-luna': {
    kind: 'tokens',
    input: 0.1,
    cachedInput: 0.01,
    output: 0.5,
  },
  'gpt-4o-mini-transcribe': { kind: 'audio', perMinute: 0.003 },
  'gpt-4o-transcribe': { kind: 'audio', perMinute: 0.006 },
} as const;

type Usage = { tokens?: TokenUsage; audioSeconds?: number | null };
type Price = (typeof PRICES)[keyof typeof PRICES];
const datedModelSuffix = /^-\d{4}-\d{2}-\d{2}$/;

function priceForModel(model: string): Price | null {
  if (Object.hasOwn(PRICES, model)) {
    return PRICES[model as keyof typeof PRICES];
  }

  const prefix = Object.keys(PRICES)
    .filter(
      (knownModel) =>
        model.startsWith(knownModel) &&
        datedModelSuffix.test(model.slice(knownModel.length)),
    )
    .sort((left, right) => right.length - left.length)[0];

  return prefix ? PRICES[prefix as keyof typeof PRICES] : null;
}

export function computeCostUsd(model: string, usage: Usage): number | null {
  const price = priceForModel(model);
  if (!price) return null;

  if (price.kind === 'audio') {
    if (usage.audioSeconds == null) return null;
    return Number(((usage.audioSeconds / 60) * price.perMinute).toFixed(6));
  }

  if (!usage.tokens) return null;

  const { inputTokens, cachedInputTokens, outputTokens } = usage.tokens;
  const uncachedInputTokens = inputTokens - cachedInputTokens;
  const cost =
    (uncachedInputTokens * price.input +
      cachedInputTokens * price.cachedInput +
      outputTokens * price.output) /
    1_000_000;

  return Number(cost.toFixed(6));
}
