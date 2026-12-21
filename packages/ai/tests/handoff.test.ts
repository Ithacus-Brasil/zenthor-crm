import { describe, expect, it } from 'vitest';
import { handoffClosingMessage } from '../src/handoff.js';

describe('handoffClosingMessage', () => {
  it.each([
    'financing',
    'wrong_number',
    'spam',
    'no_interest',
    'just_curious',
  ] as const)('keeps disqualified handoffs silent for %s', (reason) => {
    expect(handoffClosingMessage(reason, true)).toBeNull();
    expect(handoffClosingMessage(reason, false)).toBeNull();
  });

  it.each(['price_question', 'human_request'] as const)(
    'uses an announced closing for %s',
    (reason) => {
      expect(handoffClosingMessage(reason, true)).toBe(
        'Um dos nossos vendedores já te chama aqui.',
      );
      expect(handoffClosingMessage(reason, false)).toBe(
        'Um dos nossos vendedores te chama assim que a loja abrir.',
      );
    },
  );

  it('keeps silent handoffs quiet while the store is open', () => {
    expect(handoffClosingMessage('negotiation', true)).toBeNull();
  });

  it('adds one silent closing when the store is closed', () => {
    expect(handoffClosingMessage('cannot_answer', false)).toBe(
      'Nosso time te chama assim que a loja abrir.',
    );
  });

  it('uses the fixed workshop closing in either store state', () => {
    const closing =
      'Vou te passar para o nosso time da oficina, que vai te ajudar a resolver.';
    expect(handoffClosingMessage('workshop', true)).toBe(closing);
    expect(handoffClosingMessage('workshop', false)).toBe(closing);
  });
});
