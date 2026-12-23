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
    toolCalls: [
      {
        name: 'send_lineup',
        arguments: {},
        result: {
          sent: 3,
          models: ['Zenthor ZTR', 'Zenthor ZTX', 'Zenthor ZWS'],
        },
      },
    ],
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
      nameFromProfile: false,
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
        '[Foto enviada pela loja] Esse é o Zenthor ZTR.',
        '[Foto enviada pela loja] Esse é o Zenthor ZTX.',
        '[Foto enviada pela loja] Esse é o Zenthor ZWS.',
        'Loja: Vou te mostrar os modelos.',
        '[handoff: qualified]',
      ].join('\n'),
    );
  });

  it('places the lineup count intro before photos and the preference question', () => {
    expect(
      formatTranscript([
        turn({
          messages: ['Qual você prefere?'],
          lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
          toolCalls: [
            {
              name: 'send_lineup',
              arguments: {},
              result: {
                sent: 3,
                models: ['Zenthor ZTR', 'Zenthor ZTX', 'Zenthor ZWS'],
                intro: true,
              },
            },
          ],
        }),
      ]),
    ).toBe(
      [
        'Cliente: Quais tem?',
        'Loja: Trabalhamos atualmente com 3 modelos.',
        '[Foto enviada pela loja] Esse é o Zenthor ZTR.',
        '[Foto enviada pela loja] Esse é o Zenthor ZTX.',
        '[Foto enviada pela loja] Esse é o Zenthor ZWS.',
        'Loja: Qual você prefere?',
        '[handoff: qualified]',
      ].join('\n'),
    );
  });
});
