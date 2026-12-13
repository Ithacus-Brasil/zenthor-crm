import { describe, expect, it } from 'vitest';
import { mentionsTransferText, postProcess } from '../src/post-process.js';
import { makeConfig } from './fixtures.js';

describe('postProcess', () => {
  it('never sends a message containing financiamento', () => {
    const result = postProcess(
      [
        'Não trabalhamos com financiamento.',
        'A ZTX está disponível na cor vermelha.',
      ],
      {
        can_state_prices: false,
        emojis_enabled: false,
        max_message_chars: 300,
      },
    );

    expect(result.messages).toEqual(['A ZTX está disponível na cor vermelha.']);
    expect(result.dropped).toContainEqual({
      text: 'Não trabalhamos com financiamento.',
      reason: 'financing',
    });
  });

  it('splits a long reply at sentence endings and respects the limit', () => {
    const text = Array.from({ length: 7 }, () => `${'a'.repeat(98)}.`).join(
      ' ',
    );
    const result = postProcess([text], {
      can_state_prices: false,
      emojis_enabled: false,
      max_message_chars: 300,
    });

    expect(text).toHaveLength(699);
    expect(result.messages.length).toBeGreaterThanOrEqual(3);
    expect(result.messages.every((message) => message.length <= 300)).toBe(
      true,
    );
    expect(
      result.messages.slice(0, -1).every((message) => message.endsWith('.')),
    ).toBe(true);
  });

  it('drops filler, removes disabled emojis, strips markdown, and caps at four', () => {
    const result = postProcess(
      [
        'Aguarde um momento.',
        '**Olá** 🙂',
        'Mensagem 1.',
        'Mensagem 2.',
        'Mensagem 3.',
        'Mensagem 4.',
        'Mensagem 5.',
      ],
      {
        can_state_prices: false,
        emojis_enabled: false,
        max_message_chars: 80,
      },
    );

    expect(result.dropped).toContainEqual({
      text: 'Aguarde um momento.',
      reason: 'filler',
    });
    expect(result.messages).toHaveLength(4);
    expect(result.messages[0]).toBe('Olá');
    expect(result.messages.every((message) => message.length <= 80)).toBe(true);
    expect(result.messages[3]).toContain('Mensagem 5.');
  });

  it('drops empty messages and blocks prices only when prices are disabled', () => {
    const blocked = postProcess(['', 'O valor é R$ 12.500.'], {
      can_state_prices: false,
      emojis_enabled: true,
      max_message_chars: 300,
    });
    expect(blocked.messages).toEqual([]);
    expect(blocked.dropped.map((item) => item.reason)).toEqual([
      'empty',
      'price',
    ]);
    expect(blocked.priceBlocked).toBe(true);

    const allowed = postProcess(['O valor é R$ 12.500.'], {
      can_state_prices: true,
      emojis_enabled: true,
      max_message_chars: 300,
    });
    expect(allowed.messages).toEqual(['O valor é R$ 12.500.']);
    expect(allowed.priceBlocked).toBe(false);
  });

  it.each([
    'Ela sai por 999 reais.',
    'Fica 12.500 reais.',
    'São 12 mil reais.',
    'R$ 9.990',
    'Custa 1.299,90 reais.',
    'Fica _12.500 reais_.',
    'Sai por *999 reais*.',
  ])('blocks price text: %s', (text) => {
    const result = postProcess([text], {
      can_state_prices: false,
      emojis_enabled: true,
      max_message_chars: 300,
    });

    expect(result.messages).toEqual([]);
    expect(result.dropped).toContainEqual({ text, reason: 'price' });
    expect(result.priceBlocked).toBe(true);
  });

  it.each(['Autonomia de 60 km.', 'Temos 3 cores.', 'Garantia de 12 meses.'])(
    'keeps non-price quantities: %s',
    (text) => {
      const result = postProcess([text], {
        can_state_prices: false,
        emojis_enabled: true,
        max_message_chars: 300,
      });

      expect(result.messages).toEqual([text]);
      expect(result.priceBlocked).toBe(false);
    },
  );

  it('checks transfer language even when the message is dropped', () => {
    const result = postProcess(
      ['Vou transferir você para um vendedor. O valor é R$ 12.500.'],
      {
        can_state_prices: false,
        emojis_enabled: false,
        max_message_chars: 300,
      },
    );

    expect(result.messages).toEqual([]);
    expect(result.priceBlocked).toBe(true);
    expect(result.mentionsTransfer).toBe(true);
  });

  it('matches the required transfer sentences and rejects the non-transfer examples', () => {
    const positive = [
      'Vou te passar para um vendedor.',
      'Vou passar a conversa para nossa equipe de vendas.',
      'Vou transferir você para o setor de vendas.',
      'Um vendedor já vai te chamar por aqui.',
      'Nosso consultor vai falar com você.',
    ];
    const negative = [
      'Vou te passar as opções de cores da ZTX.',
      'Vou te passar o endereço da loja.',
      'Um vendedor vai passar os valores.',
      'Vou passar as fotos para você.',
    ];

    expect(positive.map(mentionsTransferText)).toEqual(
      Array.from({ length: positive.length }, () => true),
    );
    expect(negative.map(mentionsTransferText)).toEqual(
      Array.from({ length: negative.length }, () => false),
    );
  });

  it('uses the same message rules from the AI settings snapshot', () => {
    const config = makeConfig();
    expect(
      postProcess(['Vou te passar as opções de cores da ZTX.'], {
        can_state_prices: config.settings.can_state_prices,
        emojis_enabled: config.settings.emojis_enabled,
        max_message_chars: config.settings.max_message_chars,
      }).messages,
    ).toEqual(['Vou te passar as opções de cores da ZTX.']);
  });
});
