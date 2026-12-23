import { describe, expect, it } from 'vitest';
import { buildConversationMessages } from '../src/history.js';
import { makeHistoryMessage } from './fixtures.js';

describe('buildConversationMessages', () => {
  it('maps media, limits inbound images, skips unsupported types, and merges text', () => {
    const history = [
      makeHistoryMessage({ body: 'Primeira mensagem.' }),
      makeHistoryMessage({
        direction: 'out',
        senderKind: 'user',
        body: 'Resposta da loja.',
      }),
      makeHistoryMessage({
        direction: 'out',
        senderKind: 'automation',
        body: 'Segunda mensagem da loja.',
      }),
      makeHistoryMessage({
        type: 'image',
        caption: 'Olha esta scooter.',
        imageUrl: 'https://media.example.test/one',
      }),
      makeHistoryMessage({
        type: 'image',
        caption: null,
        imageUrl: 'https://media.example.test/two',
      }),
      makeHistoryMessage({
        type: 'image',
        caption: 'Quarta foto.',
        imageUrl: 'https://media.example.test/three',
      }),
      makeHistoryMessage({
        type: 'image',
        caption: 'Quinta foto.',
        imageUrl: 'https://media.example.test/four',
      }),
      makeHistoryMessage({
        type: 'audio',
        transcript: 'Quero saber o preço.',
      }),
      makeHistoryMessage({ type: 'audio', transcript: null }),
      makeHistoryMessage({ type: 'video', caption: 'Vídeo curto.' }),
      makeHistoryMessage({ type: 'document', caption: 'Manual.' }),
      makeHistoryMessage({ type: 'location' }),
      makeHistoryMessage({ type: 'sticker' }),
      makeHistoryMessage({ type: 'reaction' }),
      makeHistoryMessage({ type: 'unsupported' }),
      makeHistoryMessage({
        direction: 'out',
        senderKind: 'system',
        body: 'Aviso interno',
      }),
      makeHistoryMessage({
        direction: 'out',
        senderKind: 'ai',
        type: 'image',
        caption: 'Foto da loja.',
      }),
    ];

    expect(buildConversationMessages(history)).toEqual([
      { role: 'user', content: 'Primeira mensagem.' },
      {
        role: 'assistant',
        content: 'Resposta da loja.\nSegunda mensagem da loja.',
      },
      {
        role: 'user',
        content: '[Foto enviada pelo cliente] Olha esta scooter.',
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: '[Foto enviada pelo cliente]' },
          { type: 'image_url', url: 'https://media.example.test/two' },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Quarta foto.' },
          { type: 'image_url', url: 'https://media.example.test/three' },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Quinta foto.' },
          { type: 'image_url', url: 'https://media.example.test/four' },
        ],
      },
      {
        role: 'user',
        content:
          '[Áudio transcrito] Quero saber o preço.\n[Áudio sem transcrição]\n[Vídeo] Vídeo curto.\n[Documento] Manual.\n[Localização enviada]',
      },
      { role: 'assistant', content: '[Foto enviada pela loja] Foto da loja.' },
    ]);
  });

  it('uses only the most recent messages and omits unavailable image URLs', () => {
    const history = [
      makeHistoryMessage({ body: 'antiga' }),
      makeHistoryMessage({
        type: 'image',
        caption: 'Sem URL',
        imageUrl: null,
      }),
      makeHistoryMessage({ body: 'recente' }),
    ];

    expect(buildConversationMessages(history, { maxMessages: 2 })).toEqual([
      {
        role: 'user',
        content: '[Foto enviada pelo cliente] Sem URL\nrecente',
      },
    ]);
    expect(buildConversationMessages(history, { maxMessages: 0 })).toEqual([]);
    expect(
      buildConversationMessages(history, { maxImages: 0 })[0]?.content,
    ).toBe('antiga\n[Foto enviada pelo cliente] Sem URL\nrecente');
  });

  it('orders history from oldest to newest before retaining the recent window', () => {
    const result = buildConversationMessages([
      makeHistoryMessage({
        body: 'mais recente',
        createdAt: '2026-12-14T12:00:00.000Z',
      }),
      makeHistoryMessage({
        body: 'mais antiga',
        createdAt: '2026-12-14T11:00:00.000Z',
      }),
    ]);

    expect(result).toEqual([
      { role: 'user', content: 'mais antiga\nmais recente' },
    ]);
  });

  it('omits deleted messages from the conversation history', () => {
    expect(
      buildConversationMessages([
        makeHistoryMessage({
          body: 'Mensagem apagada',
          deletedAt: '2026-12-14T12:00:00.000Z',
        }),
        makeHistoryMessage({ body: 'Mensagem atual' }),
      ]),
    ).toEqual([{ role: 'user', content: 'Mensagem atual' }]);
  });
});
