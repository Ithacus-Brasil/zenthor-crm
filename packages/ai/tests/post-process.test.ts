import { describe, expect, it } from 'vitest';
import { MAX_MESSAGE_CHARS } from '../src/constants.js';
import {
  checkReply,
  hasQuestion,
  mentionsTransferText,
} from '../src/post-process.js';

function check(
  messages: string[],
  overrides: Partial<Parameters<typeof checkReply>[1]> = {},
) {
  return checkReply(messages, {
    can_state_prices: false,
    sellerFirstNames: [],
    contactNames: [],
    ...overrides,
  });
}

describe('checkReply', () => {
  it('strips markdown and always removes emojis', () => {
    const result = check(['**Olá** 🙂 🇧🇷 1️⃣ 👍🏽'], {
      can_state_prices: true,
    });

    expect(result.messages).toEqual(['Olá']);
    expect(result.violations).toEqual([]);
  });

  it('preserves an internal newline in a short model description', () => {
    const text =
      'O {modelo A} faz cerca de {autonomia A} km por carga, aguenta até {carga A} kg e pode rodar na chuva. É bom pra cidade.\nO {modelo B} faz cerca de {autonomia B} km por carga, aguenta até {carga B} kg e pode rodar na chuva. É bom pra trabalho.';
    const result = check([text]);

    expect(text.length).toBeLessThanOrEqual(MAX_MESSAGE_CHARS);
    expect(result.messages).toEqual([text]);
    expect(result.violations).toEqual([]);
  });

  it('splits long replies at sentence endings and respects the limit', () => {
    const text = Array.from({ length: 7 }, () => `${'a'.repeat(98)}.`).join(
      ' ',
    );
    const result = check([text]);

    expect(text).toHaveLength(699);
    expect(result.messages).toHaveLength(3);
    expect(
      result.messages.every((message) => message.length <= MAX_MESSAGE_CHARS),
    ).toBe(true);
    expect(
      result.messages.slice(0, -1).every((message) => message.endsWith('.')),
    ).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('flags more than three messages after splitting', () => {
    const text = Array.from({ length: 10 }, () => `${'a'.repeat(98)}.`).join(
      ' ',
    );
    const result = check([text]);

    expect(result.messages.length).toBeGreaterThan(3);
    expect(result.violations).toEqual(['too_many_messages']);
  });

  it('flags more than three provided messages', () => {
    const result = check(['Um.', 'Dois.', 'Três.', 'Quatro.']);

    expect(result.violations).toEqual(['too_many_messages']);
  });

  it('flags questions in more than one message', () => {
    const result = check(['Qual modelo?', 'Qual cor?']);

    expect(result.violations).toEqual(['too_many_questions']);
  });

  it('does not count a courtesy greeting as a separate question', () => {
    const result = check([
      'Olá, tudo bem? Seja bem-vindo à Loja!',
      'Como posso te ajudar?',
    ]);

    expect(result.messages).toEqual([
      'Olá, tudo bem? Seja bem-vindo à Loja!',
      'Como posso te ajudar?',
    ]);
    expect(result.violations).toEqual([]);
  });

  it.each([
    { message: 'Oi, tudo bem? Seja bem-vindo à X!', expected: false },
    { message: 'Olá, tudo bem? Qual modelo?', expected: true },
    { message: 'Tudo bem? Qual modelo?', expected: true },
  ])(
    'detects real questions after courtesy greetings',
    ({ message, expected }) => {
      expect(hasQuestion(message)).toBe(expected);
    },
  );

  it('drops waiting phrases anywhere in a message', () => {
    const text = `${'Olá. '.repeat(25)}Só um instante, já te retorno.`;
    const result = check([text]);

    expect(result.messages).toEqual([]);
    expect(result.dropped).toEqual([{ text, reason: 'waiting_phrase' }]);
    expect(result.violations).toEqual(['waiting_phrase']);
  });

  it.each([
    'É mais de 10 mil?',
    'Em até 10x.',
    'Em até 10 vezes.',
    'Parcelamos 10 vezes no cartão',
    '10 vezes no cartão',
    'Parcelamos em 10 vezes mais carregador grátis',
    '12x sem juros.',
    '12x mais entrada',
    '10 parcelas.',
    'uns 15 mil.',
    'São 12 parcelas.',
  ])('blocks price and installment references: %s', (text) => {
    const result = check([text]);

    expect(result.messages).toEqual([]);
    expect(result.dropped).toEqual([{ text, reason: 'price' }]);
    expect(result.violations).toEqual(['price']);
  });

  it.each([
    '2 mil watts',
    '2 vezes por semana',
    '3 mil km',
    '2x mais econômica',
    '2x mais autonomia',
    '2x mais cara',
    '2 vezes mais autonomia',
  ])('allows non-price quantities: %s', (text) => {
    const result = check([text]);

    expect(result.messages).toEqual([text]);
    expect(result.violations).toEqual([]);
  });

  it('allows prices and installments when price disclosure is enabled', () => {
    const result = check(['A parcela fica em até 10x.'], {
      can_state_prices: true,
    });

    expect(result.messages).toEqual(['A parcela fica em até 10x.']);
    expect(result.violations).toEqual([]);
  });

  it('allows a financing sentence with an earlier negation', () => {
    const text =
      'Para esses modelos não trabalhamos com financiamento, mas dá para parcelar no cartão.';
    const result = check([text]);

    expect(result.messages).toEqual([text]);
    expect(result.violations).toEqual([]);
  });

  it('does not let a negation in another clause hide financing', () => {
    const text = 'Não aceitamos boleto, mas temos financiamento.';
    const result = check([text]);

    expect(result.messages).toEqual([]);
    expect(result.dropped).toEqual([{ text, reason: 'financing' }]);
    expect(result.violations).toEqual(['financing']);
  });

  it('keeps financing negation across commas in the same clause', () => {
    const text = 'Não oferecemos, no momento, financiamento.';
    const result = check([text]);

    expect(result.messages).toEqual([text]);
    expect(result.violations).toEqual([]);
  });

  it('does not apply a negation across multiple first-person plural verbs', () => {
    const text = 'Não exigimos entrada, oferecemos financiamento.';
    const result = check([text]);

    expect(result.messages).toEqual([]);
    expect(result.dropped).toEqual([{ text, reason: 'financing' }]);
    expect(result.violations).toEqual(['financing']);
  });

  it('drops an unnegated financing sentence', () => {
    const text = 'Temos financiamento para esse modelo.';
    const result = check([text]);

    expect(result.messages).toEqual([]);
    expect(result.dropped).toEqual([{ text, reason: 'financing' }]);
    expect(result.violations).toEqual(['financing']);
  });

  it.each(['Consignado.', 'Empréstimo pessoal.', 'Crédito pessoal.'])(
    'blocks loan products: %s',
    (text) => {
      const result = check([text]);

      expect(result.messages).toEqual([]);
      expect(result.dropped).toEqual([{ text, reason: 'loan' }]);
      expect(result.violations).toEqual(['loan']);
    },
  );

  it('matches seller names by whole word without case or accent sensitivity', () => {
    const result = check(['Fale com o JOÃO depois.'], {
      sellerFirstNames: ['João'],
    });

    expect(result.dropped).toEqual([
      { text: 'Fale com o JOÃO depois.', reason: 'seller_name' },
    ]);
    expect(result.violations).toEqual(['seller_name']);
    expect(
      check(['A Anamarina pode ajudar.'], {
        sellerFirstNames: ['Marina'],
      }).violations,
    ).toEqual([]);
  });

  it('allows the contact to share a seller first name', () => {
    const result = check(['Marina, posso te ajudar?'], {
      sellerFirstNames: ['Marina'],
      contactNames: ['Marina Souza'],
    });

    expect(result.messages).toEqual(['Marina, posso te ajudar?']);
    expect(result.violations).toEqual([]);
  });

  it('drops empty and emoji-only messages', () => {
    const result = check(['', '🙂']);

    expect(result.messages).toEqual([]);
    expect(result.dropped.map(({ reason }) => reason)).toEqual([
      'empty',
      'empty',
    ]);
    expect(result.violations).toEqual(['empty']);
  });

  it('drops transfer text and signals handoff without a retry violation', () => {
    const text = 'Vou te passar para um vendedor.';
    const result = check([text]);

    expect(result.dropped).toEqual([{ text, reason: 'transfer' }]);
    expect(result.mentionsTransfer).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('matches transfer phrases', () => {
    expect(mentionsTransferText('Um vendedor já vai te chamar por aqui.')).toBe(
      true,
    );
    expect(
      mentionsTransferText('Vou te passar as opções de cores da ZTX.'),
    ).toBe(false);
  });
});
