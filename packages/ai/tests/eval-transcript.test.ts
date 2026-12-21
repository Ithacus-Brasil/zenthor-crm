import { describe, expect, it } from 'vitest';
import { formatCustomerMessage, formatTranscript } from '../eval/transcript.js';
import type { EvalTurnRecord } from '../eval/types.js';

function turn(overrides: Partial<EvalTurnRecord> = {}): EvalTurnRecord {
  return {
    turn: 1,
    customer: {
      type: 'text',
      body: 'Quais tem?',
      caption: null,
      transcript: null,
      imageUrl: null,
    },
    customerText: 'Quais tem?',
    messages: ['Vou te mostrar os modelos.'],
    toolCalls: [{ name: 'send_lineup', arguments: {}, result: { sent: 3 } }],
    handoff: {
      reason: 'qualified',
      qualificationComplete: true,
      question: null,
      source: 'forced_qualified',
    },
    plan: null,
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    latencyMs: 0,
    error: null,
    contact: {
      status: 'lead',
      name: null,
      city: null,
      modelInterest: null,
      inGoiania: null,
      purchaseType: null,
      paymentInterest: [],
      colorInterest: null,
      usage: null,
      dailyDistanceKm: null,
    },
    photosSent: 1,
    createdAt: '2026-12-16T17:00:00.000Z',
    ...overrides,
  };
}

describe('eval transcript formatting', () => {
  it('formats audio and image customer messages', () => {
    expect(
      formatCustomerMessage({
        type: 'audio',
        body: null,
        caption: null,
        transcript: 'oi boa tarde',
        imageUrl: null,
      }),
    ).toBe('[Áudio transcrito] oi boa tarde');
    expect(
      formatCustomerMessage({
        type: 'image',
        body: '[Foto enviada pelo cliente] vocês tem essa?',
        caption: 'vocês tem essa?',
        transcript: null,
        imageUrl: null,
      }),
    ).toBe('[Foto enviada pelo cliente] vocês tem essa?');
  });

  it('formats customer, tool, photo, store, and handoff lines', () => {
    expect(formatTranscript([turn()])).toBe(
      [
        'Cliente: Quais tem?',
        '[ferramenta: send_lineup]',
        '[Foto enviada pela loja]',
        'Loja: Vou te mostrar os modelos.',
        '[handoff: qualified]',
      ].join('\n'),
    );
  });
});
