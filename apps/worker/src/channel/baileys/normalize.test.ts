import { proto, type WAMessage } from '@whiskeysockets/baileys';
import { describe, expect, it } from 'vitest';
import {
  isBaileysProtocolMessage,
  mapBaileysStatus,
  normalizeBaileysHistory,
  normalizeBaileysMessageEdit,
  normalizeBaileysMessageRevoke,
  normalizeBaileysMessage,
} from './normalize.js';

function fixture(
  content: Record<string, unknown> | null,
  overrides: Record<string, unknown> = {},
): WAMessage {
  return {
    key: {
      remoteJid: '5511991234567@s.whatsapp.net',
      fromMe: false,
      id: 'wamid-1',
    },
    messageTimestamp: 1_765_534_800,
    pushName: 'Ana',
    message: content,
    ...overrides,
  } as unknown as WAMessage;
}

describe('normalizeBaileysMessage', () => {
  it.each([
    ['group', '5511991234567-123@g.us'],
    ['status broadcast', 'status@broadcast'],
    ['newsletter', 'newsletter-1@newsletter'],
    ['broadcast', '5511991234567@broadcast'],
  ])('ignores %s chats', (_name, remoteJid) => {
    const message = fixture(
      { conversation: 'ignored' },
      { key: { remoteJid, fromMe: false, id: 'ignored' } },
    );

    expect(normalizeBaileysMessage(message)).toBeNull();
  });

  it('ignores protocol messages and identifies them for debug logging', () => {
    const message = fixture({
      protocolMessage: { type: 0 },
    });

    expect(isBaileysProtocolMessage(message)).toBe(true);
    expect(normalizeBaileysMessage(message)).toBeNull();
  });

  it('normalizes REVOKE protocol messages', () => {
    expect(
      normalizeBaileysMessageRevoke(
        fixture({
          protocolMessage: {
            type: proto.Message.ProtocolMessage.Type.REVOKE,
            key: { id: 'revoked-1', fromMe: true },
          },
        }),
      ),
    ).toEqual({
      providerMessageId: 'revoked-1',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe: false,
    });
  });

  it('ignores messages without content', () => {
    expect(normalizeBaileysMessage(fixture(null))).toBeNull();
  });

  it('unwraps ephemeral messages', () => {
    expect(
      normalizeBaileysMessage(
        fixture({
          ephemeralMessage: { message: { conversation: 'ephemeral' } },
        }),
      ),
    ).toMatchObject({ type: 'text', body: 'ephemeral' });
  });

  it('does not persist media or captions from view-once messages', () => {
    const fixtures = [
      {
        viewOnceMessage: {
          message: {
            imageMessage: { mimetype: 'image/jpeg', caption: 'Privada' },
          },
        },
      },
      {
        viewOnceMessageV2: {
          message: {
            videoMessage: { mimetype: 'video/mp4', caption: 'Privada' },
          },
        },
      },
      {
        viewOnceMessageV2Extension: {
          message: {
            imageMessage: { mimetype: 'image/jpeg', caption: 'Privada' },
          },
        },
      },
      {
        imageMessage: {
          mimetype: 'image/jpeg',
          caption: 'Privada',
          viewOnce: true,
        },
      },
    ];

    for (const content of fixtures) {
      const message = normalizeBaileysMessage(fixture(content));
      expect(message).toMatchObject({
        type: 'unsupported',
        body: null,
        caption: null,
      });
      expect(message).not.toHaveProperty('media');
    }
  });

  it('unwraps document-with-caption messages', () => {
    expect(
      normalizeBaileysMessage(
        fixture({
          documentWithCaptionMessage: {
            message: {
              documentMessage: {
                mimetype: 'application/pdf',
                caption: 'Fatura',
                fileName: 'fatura.pdf',
              },
            },
          },
        }),
      ),
    ).toMatchObject({
      type: 'document',
      caption: 'Fatura',
      media: { mime: 'application/pdf', fileName: 'fatura.pdf' },
    });
  });

  it('maps conversation and extended text messages', () => {
    expect(
      normalizeBaileysMessage(fixture({ conversation: 'Oi' })),
    ).toMatchObject({ type: 'text', body: 'Oi' });
    expect(
      normalizeBaileysMessage(
        fixture({
          extendedTextMessage: {
            text: 'Olá',
            contextInfo: { stanzaId: 'quoted-1' },
          },
        }),
      ),
    ).toMatchObject({
      type: 'text',
      body: 'Olá',
      quotedProviderMessageId: 'quoted-1',
    });
  });

  it('omits the store push name from messages sent by the store', () => {
    const message = fixture(
      { conversation: 'Olá' },
      {
        key: {
          remoteJid: '5511991234567@s.whatsapp.net',
          fromMe: true,
          id: 'outbound-1',
        },
        pushName: 'Nome da loja',
      },
    );

    expect(normalizeBaileysMessage(message)).toMatchObject({
      fromMe: true,
      pushName: null,
    });
  });

  it('folds an existing delivery receipt into a fromMe message', () => {
    const message = fixture(
      { conversation: 'Entregue' },
      {
        key: {
          remoteJid: '5511991234567@s.whatsapp.net',
          fromMe: true,
          id: 'outbound-receipt-1',
        },
        status: 4,
      },
    );

    expect(normalizeBaileysMessage(message)).toMatchObject({
      fromMe: true,
      status: 'read',
    });
  });

  it('does not attach error acknowledgements to ingested fromMe messages', () => {
    const message = fixture(
      { conversation: 'Rejeitada' },
      {
        key: {
          remoteJid: '5511991234567@s.whatsapp.net',
          fromMe: true,
          id: 'outbound-rejected-1',
        },
        status: 0,
      },
    );

    expect(normalizeBaileysMessage(message)).not.toHaveProperty('status');
  });

  it('maps image and video messages with captions and media metadata', () => {
    const image = normalizeBaileysMessage(
      fixture({
        imageMessage: {
          mimetype: 'image/jpeg',
          fileLength: 128,
          caption: 'Foto',
        },
      }),
    );
    const video = normalizeBaileysMessage(
      fixture({
        videoMessage: {
          mimetype: 'video/mp4',
          fileLength: 256,
          seconds: 12,
          caption: 'Passeio',
        },
      }),
    );

    expect(image).toMatchObject({
      type: 'image',
      caption: 'Foto',
      media: { mime: 'image/jpeg', size: 128 },
    });
    expect(image?.media?.ref).toMatchObject({
      provider: 'baileys',
      key: { id: 'wamid-1' },
    });
    expect(video).toMatchObject({
      type: 'video',
      caption: 'Passeio',
      media: { mime: 'video/mp4', size: 256, durationS: 12 },
    });
  });

  it('maps voice notes to audio with their duration', () => {
    expect(
      normalizeBaileysMessage(
        fixture({
          audioMessage: {
            mimetype: 'audio/ogg; codecs=opus',
            seconds: 7,
            ptt: true,
          },
        }),
      ),
    ).toMatchObject({
      type: 'audio',
      media: { mime: 'audio/ogg; codecs=opus', durationS: 7 },
    });
  });

  it('maps video notes to video with media metadata', () => {
    expect(
      normalizeBaileysMessage(
        fixture({
          ptvMessage: {
            mimetype: 'video/mp4',
            fileLength: 512,
            seconds: 9,
          },
        }),
      ),
    ).toMatchObject({
      type: 'video',
      media: { mime: 'video/mp4', size: 512, durationS: 9 },
    });
  });

  it('maps location and live-location messages', () => {
    const location = normalizeBaileysMessage(
      fixture({
        locationMessage: {
          degreesLatitude: -23.5,
          degreesLongitude: -46.6,
          name: 'Centro',
          address: 'São Paulo',
        },
      }),
    );
    const liveLocation = normalizeBaileysMessage(
      fixture({
        liveLocationMessage: {
          degreesLatitude: -23.5,
          degreesLongitude: -46.6,
        },
      }),
    );

    expect(location).toMatchObject({
      type: 'location',
      location: { lat: -23.5, lng: -46.6, name: 'Centro' },
    });
    expect(liveLocation).toMatchObject({
      type: 'location',
      location: { lat: -23.5, lng: -46.6 },
    });
  });

  it('maps stickers and reactions', () => {
    const sticker = normalizeBaileysMessage(
      fixture({
        stickerMessage: { mimetype: 'image/webp', fileLength: 40 },
      }),
    );
    const reaction = normalizeBaileysMessage(
      fixture({
        reactionMessage: {
          text: '❤️',
          key: { id: 'target-1' },
        },
      }),
    );

    expect(sticker).toMatchObject({
      type: 'sticker',
      media: { mime: 'image/webp', size: 40 },
    });
    expect(reaction).toMatchObject({
      type: 'reaction',
      body: '❤️',
      reactionTargetId: 'target-1',
    });
  });

  it('maps unsupported content and extracts ad referral fields', () => {
    const message = normalizeBaileysMessage(
      fixture({
        pollCreationMessage: {
          contextInfo: {
            stanzaId: 'quoted-2',
            conversionSource: 'instagram',
            externalAdReply: {
              title: 'Oferta',
              sourceUrl: 'https://example.test/ad',
              sourceId: 'ad-1',
              sourceType: 'ad',
              ctwaClid: 'clid-1',
              mediaUrl: 'https://example.test/image.jpg',
            },
          },
        },
      }),
    );

    expect(message).toMatchObject({
      type: 'unsupported',
      quotedProviderMessageId: 'quoted-2',
      adReferral: {
        title: 'Oferta',
        sourceUrl: 'https://example.test/ad',
        sourceId: 'ad-1',
        sourceType: 'ad',
        ctwaClid: 'clid-1',
        mediaUrl: 'https://example.test/image.jpg',
      },
    });
  });

  it('uses phone alternatives for LIDs and preserves a phone-less LID', () => {
    const withAlternative = fixture(
      { conversation: 'Oi' },
      {
        key: {
          remoteJid: '123456789@lid',
          senderPn: '5511991234567@s.whatsapp.net',
          fromMe: false,
          id: 'lid-1',
        },
      },
    );
    const withoutAlternative = fixture(
      { conversation: 'Oi' },
      {
        key: {
          remoteJid: '987654321@lid',
          fromMe: false,
          id: 'lid-2',
        },
      },
    );

    expect(normalizeBaileysMessage(withAlternative)).toMatchObject({
      chatJid: '123456789@lid',
      phoneE164: '+5511991234567',
    });
    expect(normalizeBaileysMessage(withoutAlternative)).toMatchObject({
      chatJid: '987654321@lid',
      phoneE164: null,
    });
  });

  it('does not use sender phone alternatives for a fromMe LID', () => {
    const fromMeWithoutRecipientAlternative = fixture(
      { conversation: 'Enviada pela loja' },
      {
        key: {
          remoteJid: '987654321@lid',
          senderPn: '5511990000000@s.whatsapp.net',
          participantPn: '5511990000000@s.whatsapp.net',
          fromMe: true,
          id: 'from-me-lid-1',
        },
      },
    );
    const fromMeWithRecipientAlternative = fixture(
      { conversation: 'Enviada pela loja' },
      {
        key: {
          remoteJid: '987654321@lid',
          remoteJidAlt: '5511991234567@s.whatsapp.net',
          senderPn: '5511990000000@s.whatsapp.net',
          fromMe: true,
          id: 'from-me-lid-2',
        },
      },
    );

    expect(
      normalizeBaileysMessage(fromMeWithoutRecipientAlternative),
    ).toMatchObject({ phoneE164: null });
    expect(
      normalizeBaileysMessage(fromMeWithRecipientAlternative),
    ).toMatchObject({ phoneE164: '+5511991234567' });
  });

  it('normalizes timestamps and phones from WhatsApp JIDs', () => {
    expect(
      normalizeBaileysMessage(fixture({ conversation: 'Oi' })),
    ).toMatchObject({
      phoneE164: '+5511991234567',
      timestamp: new Date(1_765_534_800 * 1000),
    });
  });
});

describe('normalizeBaileysMessageEdit', () => {
  it.each([false, true])('normalizes a text edit from %s', (fromMe) => {
    const message = fixture(
      {
        protocolMessage: {
          type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
          key: { id: 'target-message', fromMe },
          editedMessage: { conversation: 'Texto atualizado' },
        },
      },
      {
        key: {
          remoteJid: '5511991234567@s.whatsapp.net',
          fromMe,
          id: 'protocol-edit',
        },
      },
    );

    expect(normalizeBaileysMessageEdit(message)).toEqual({
      providerMessageId: 'target-message',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe,
      body: 'Texto atualizado',
      caption: null,
    });
  });

  it('normalizes an alternate phone address for edits on a LID chat', () => {
    const edit = fixture(
      {
        protocolMessage: {
          type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
          key: { id: 'target-lid-message' },
          editedMessage: { conversation: 'Texto editado' },
        },
      },
      {
        key: {
          remoteJid: '123456789@lid',
          remoteJidAlt: '5511991234567@s.whatsapp.net',
          fromMe: false,
          id: 'protocol-edit',
        },
      },
    );

    expect(normalizeBaileysMessageEdit(edit)).toMatchObject({
      chatJid: '123456789@lid',
      phoneE164: '+5511991234567',
    });
  });

  it('normalizes edited media captions and ignores other protocol messages', () => {
    const captionEdit = fixture({
      protocolMessage: {
        type: proto.Message.ProtocolMessage.Type.MESSAGE_EDIT,
        key: { id: 'target-photo' },
        editedMessage: {
          imageMessage: { caption: 'Legenda atualizada' },
        },
      },
    });
    const otherProtocol = fixture({
      protocolMessage: {
        type: proto.Message.ProtocolMessage.Type.REVOKE,
        key: { id: 'target-photo' },
        editedMessage: { conversation: 'ignored' },
      },
    });

    expect(normalizeBaileysMessageEdit(captionEdit)).toEqual({
      providerMessageId: 'target-photo',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: '+5511991234567',
      fromMe: false,
      body: null,
      caption: 'Legenda atualizada',
    });
    expect(normalizeBaileysMessageEdit(otherProtocol)).toBeNull();
  });
});

describe('normalizeBaileysHistory', () => {
  it('normalizes direct chats, contacts and messages only', () => {
    const history = normalizeBaileysHistory({
      chats: [
        { id: '5511991234567@s.whatsapp.net', unreadCount: 3 },
        { id: '12345@g.us', unreadCount: 8 },
        { id: '123456@lid', unreadCount: null },
      ] as never,
      contacts: [
        {
          id: '5511991234567@s.whatsapp.net',
          name: null,
          notify: 'Saved name',
          verifiedName: 'Verified name',
        },
        {
          id: '123456@lid',
          name: null,
          notify: null,
          verifiedName: 'Verified LID',
        },
        { id: '12345@g.us', name: 'Group' },
        { id: '5511997654321@s.whatsapp.net' },
      ] as never,
      messages: [
        fixture({ conversation: 'Direct message' }),
        fixture(
          { conversation: 'Group message' },
          {
            key: {
              remoteJid: '12345@g.us',
              fromMe: false,
              id: 'group-message',
            },
          },
        ),
      ],
    });

    expect(history).toEqual({
      messages: [
        expect.objectContaining({
          providerMessageId: 'wamid-1',
          body: 'Direct message',
        }),
      ],
      contacts: [
        { jid: '5511991234567@s.whatsapp.net', name: 'Saved name' },
        { jid: '123456@lid', name: 'Verified LID' },
      ],
      chats: [
        { jid: '5511991234567@s.whatsapp.net', unreadCount: 3 },
        { jid: '123456@lid', unreadCount: null },
      ],
    });
  });

  it('uses history PN alternatives for inbound LID messages only', () => {
    const lid = '123456789@lid';
    const pn = '5511991234567@s.whatsapp.net';
    const inbound = fixture(
      { conversation: 'Mensagem histórica' },
      {
        key: {
          remoteJid: lid,
          fromMe: false,
          id: 'lid-history-inbound',
        },
      },
    );
    const fromMe = fixture(
      { conversation: 'Mensagem enviada' },
      {
        key: {
          remoteJid: lid,
          fromMe: true,
          id: 'lid-history-from-me',
        },
      },
    );

    const history = normalizeBaileysHistory({
      chats: [
        {
          id: lid,
          lidJid: lid,
          pnJid: pn,
          unreadCount: 1,
        },
      ] as never,
      contacts: [
        {
          id: lid,
          lid,
          jid: pn,
        },
      ] as never,
      messages: [inbound, fromMe],
    });

    expect(history.messages).toEqual([
      expect.objectContaining({
        providerMessageId: 'lid-history-inbound',
        chatJid: lid,
        phoneE164: '+5511991234567',
      }),
      expect.objectContaining({
        providerMessageId: 'lid-history-from-me',
        chatJid: lid,
        phoneE164: null,
      }),
    ]);
  });
});

describe('mapBaileysStatus', () => {
  it.each([
    [0, 'error'],
    [2, 'sent'],
    [3, 'delivered'],
    [4, 'read'],
    [5, 'read'],
    [1, null],
    [6, null],
  ] as const)('maps Baileys status %s to %s', (status, expected) => {
    expect(mapBaileysStatus(status)).toBe(expected);
  });
});
