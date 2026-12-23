import {
  BufferJSON,
  getContentType,
  proto,
  type Chat,
  type Contact,
  type WAMessage,
} from '@whiskeysockets/baileys';
import type {
  AdReferral,
  HistoryBatch,
  InboundMessageEdit,
  InboundLocation,
  InboundMessage,
  InboundMessageRevoke,
  MessageType,
  ProviderMediaRef,
  StatusUpdate,
} from '../types.js';

type JsonObject = Record<string, unknown>;
type BaileysContent = NonNullable<WAMessage['message']>;

const WRAPPER_KEYS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
] as const;
const VIEW_ONCE_WRAPPER_KEYS = [
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
] as const;

function asObject(value: unknown): JsonObject | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function unwrapContent(
  content: WAMessage['message'],
): BaileysContent | undefined {
  let current: BaileysContent | undefined = content ?? undefined;

  for (let depth = 0; current && depth < 8; depth += 1) {
    const object = asObject(current);
    let nested: unknown;
    for (const key of WRAPPER_KEYS) {
      const wrapper = asObject(object?.[key]);
      if (wrapper?.message) {
        nested = wrapper.message;
        break;
      }
    }
    if (!nested) return current;
    current = nested as BaileysContent;
  }

  return current;
}

function containsViewOnce(content: WAMessage['message']): boolean {
  let current: BaileysContent | undefined = content ?? undefined;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const object = asObject(current);
    if (
      VIEW_ONCE_WRAPPER_KEYS.some(
        (key) => asObject(object?.[key])?.message !== undefined,
      )
    ) {
      return true;
    }
    const contentType = getContentType(current);
    if (contentType && asObject(object?.[contentType])?.viewOnce === true) {
      return true;
    }
    let nested: unknown;
    for (const key of WRAPPER_KEYS) {
      const wrapper = asObject(object?.[key]);
      if (wrapper?.message) {
        nested = wrapper.message;
        break;
      }
    }
    if (!nested) return false;
    current = nested as BaileysContent;
  }
  return false;
}

function jidPhone(jid: unknown): string | null {
  if (typeof jid !== 'string') return null;
  const local = jid.endsWith('@s.whatsapp.net')
    ? jid.slice(0, -'@s.whatsapp.net'.length).split(':')[0]
    : jid;
  if (!local || !/^\+?[1-9]\d{7,14}$/.test(local)) return null;
  return local.startsWith('+') ? local : `+${local}`;
}

function phoneE164FromKey(
  chatJid: string,
  keyObject: Record<string, unknown> | null,
  fromMe: boolean,
): string | null {
  return (
    jidPhone(chatJid) ??
    jidPhone(keyObject?.remoteJidAlt) ??
    (fromMe
      ? null
      : (jidPhone(keyObject?.senderPn) ?? jidPhone(keyObject?.participantPn)))
  );
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  const toNumber = asObject(value)?.toNumber;
  if (typeof toNumber === 'function') {
    try {
      const number = toNumber.call(value) as number;
      return Number.isFinite(number) ? number : null;
    } catch {
      return null;
    }
  }
  return null;
}

function messageDate(value: unknown): Date {
  const seconds = numberValue(value);
  return new Date((seconds ?? 0) * 1000);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function mediaReference(message: WAMessage): ProviderMediaRef {
  return {
    provider: 'baileys',
    message: JSON.parse(
      JSON.stringify(message.message, BufferJSON.replacer),
    ) as JsonObject,
    key: JSON.parse(
      JSON.stringify(message.key, BufferJSON.replacer),
    ) as JsonObject,
  };
}

function contextInfoFor(
  content: WAMessage['message'],
  contentType: string,
): JsonObject | null {
  const contentObject = asObject(content);
  const messageContent = asObject(contentObject?.[contentType]);
  return asObject(messageContent?.contextInfo);
}

function adReferralFrom(contextInfo: JsonObject | null): AdReferral | null {
  if (!contextInfo) return null;
  const externalAdReply = asObject(contextInfo.externalAdReply);
  const referral: AdReferral = {};
  const fields: (keyof AdReferral)[] = [
    'title',
    'body',
    'sourceUrl',
    'sourceId',
    'sourceType',
    'ctwaClid',
    'mediaUrl',
  ];

  for (const field of fields) {
    const value =
      field === 'sourceType'
        ? (externalAdReply?.[field] ?? contextInfo.conversionSource)
        : field === 'ctwaClid'
          ? (externalAdReply?.[field] ?? contextInfo.ctwaClid)
          : externalAdReply?.[field];
    const stringValue = optionalString(value);
    if (stringValue) referral[field] = stringValue;
  }

  return Object.keys(referral).length > 0 ? referral : null;
}

function ignoredChat(chatJid: string): boolean {
  return (
    chatJid.endsWith('@g.us') ||
    chatJid === 'status@broadcast' ||
    chatJid.endsWith('@newsletter') ||
    chatJid.endsWith('@broadcast')
  );
}

function isDirectJid(jid: unknown): jid is string {
  return (
    typeof jid === 'string' &&
    (jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid'))
  );
}

function isPhoneJid(jid: unknown): jid is string {
  return typeof jid === 'string' && jid.endsWith('@s.whatsapp.net');
}

function phoneAlternatives(
  chats: Chat[],
  contacts: Contact[],
): Map<string, string> {
  const phonesByLid = new Map<string, string>();
  const addMapping = (values: unknown[]) => {
    const lid = values.find(
      (value): value is string =>
        typeof value === 'string' && value.endsWith('@lid'),
    );
    const phoneJid = values.find(isPhoneJid);
    const phone = jidPhone(phoneJid);
    if (lid && phone) phonesByLid.set(lid, phone);
  };

  for (const chat of chats) {
    addMapping([chat.id, chat.lidJid, chat.pnJid]);
  }
  for (const contact of contacts) {
    addMapping([contact.id, contact.lid, contact.jid]);
  }
  return phonesByLid;
}

export function normalizeBaileysHistory(history: {
  chats: Chat[];
  contacts: Contact[];
  messages: WAMessage[];
  progress?: number | null;
}): HistoryBatch {
  const phonesByLid = phoneAlternatives(history.chats, history.contacts);
  return {
    messages: history.messages
      .map(normalizeBaileysMessage)
      .filter((message): message is InboundMessage => message !== null)
      .map((message) => {
        if (message.fromMe || !message.chatJid.endsWith('@lid')) return message;
        const phoneE164 = phonesByLid.get(message.chatJid);
        return phoneE164 ? { ...message, phoneE164 } : message;
      }),
    contacts: history.contacts.flatMap((contact) => {
      const jid = [contact.id, contact.jid, contact.lid].find(isDirectJid);
      const name = contact.name ?? contact.notify ?? contact.verifiedName;
      return jid && typeof name === 'string' ? [{ jid, name }] : [];
    }),
    chats: history.chats.flatMap((chat) =>
      isDirectJid(chat.id)
        ? [
            {
              jid: chat.id,
              unreadCount:
                typeof chat.unreadCount === 'number' ? chat.unreadCount : null,
            },
          ]
        : [],
    ),
    ...(history.progress !== undefined ? { progress: history.progress } : {}),
  };
}

export function isBaileysProtocolMessage(message: WAMessage): boolean {
  const content = unwrapContent(message.message);
  return Boolean(content && getContentType(content) === 'protocolMessage');
}

export function normalizeBaileysMessage(
  waMessage: WAMessage,
): InboundMessage | null {
  const key = waMessage.key;
  const keyObject = asObject(key);
  const chatJid =
    optionalString(key.remoteJid) ?? optionalString(keyObject?.remoteJidAlt);
  const providerMessageId = optionalString(key.id);
  if (!chatJid || !providerMessageId || ignoredChat(chatJid)) return null;

  const content = unwrapContent(waMessage.message);
  if (!content) return null;
  const contentType = getContentType(content);
  if (!contentType || contentType === 'protocolMessage') return null;

  const contentObject = asObject(content);
  const value = contentObject?.[contentType];
  const contentValue = asObject(value);
  const contextInfo = contextInfoFor(content, contentType);
  const fromMe = Boolean(key.fromMe);
  const phoneE164 = phoneE164FromKey(chatJid, keyObject, fromMe);
  const mappedStatus = fromMe ? mapBaileysStatus(waMessage.status) : null;
  const status = mappedStatus === 'error' ? null : mappedStatus;
  const message: InboundMessage = {
    providerMessageId,
    chatJid,
    phoneE164,
    fromMe,
    ...(status ? { status } : {}),
    timestamp: messageDate(waMessage.messageTimestamp),
    pushName: fromMe ? null : (waMessage.pushName ?? null),
    type: 'unsupported' as MessageType,
    body: null as string | null,
    caption: null as string | null,
    quotedProviderMessageId: optionalString(contextInfo?.stanzaId) ?? null,
    reactionTargetId: null as string | null,
    adReferral: adReferralFrom(contextInfo),
  };

  if (containsViewOnce(waMessage.message)) return message;

  const createMedia = (
    mime: unknown,
    size: unknown,
    durationS: unknown,
    fileName: unknown,
  ) => ({
    ref: mediaReference(waMessage),
    mime: optionalString(mime) ?? 'application/octet-stream',
    size: numberValue(size),
    durationS: numberValue(durationS),
    fileName: optionalString(fileName) ?? null,
  });

  switch (contentType) {
    case 'conversation':
      message.type = 'text';
      message.body = typeof value === 'string' ? value : null;
      break;
    case 'extendedTextMessage':
      message.type = 'text';
      message.body = optionalString(contentValue?.text) ?? null;
      break;
    case 'imageMessage':
      message.type = 'image';
      message.caption = optionalString(contentValue?.caption) ?? null;
      message.media = createMedia(
        contentValue?.mimetype,
        contentValue?.fileLength,
        null,
        contentValue?.fileName,
      );
      break;
    case 'videoMessage':
    case 'ptvMessage':
      message.type = 'video';
      message.caption = optionalString(contentValue?.caption) ?? null;
      message.media = createMedia(
        contentValue?.mimetype,
        contentValue?.fileLength,
        contentValue?.seconds,
        contentValue?.fileName,
      );
      break;
    case 'audioMessage':
      message.type = 'audio';
      message.media = createMedia(
        contentValue?.mimetype,
        contentValue?.fileLength,
        contentValue?.seconds,
        null,
      );
      break;
    case 'documentMessage':
      message.type = 'document';
      message.caption = optionalString(contentValue?.caption) ?? null;
      message.media = createMedia(
        contentValue?.mimetype,
        contentValue?.fileLength,
        null,
        contentValue?.fileName,
      );
      break;
    case 'locationMessage':
    case 'liveLocationMessage': {
      message.type = 'location';
      const lat = numberValue(contentValue?.degreesLatitude);
      const lng = numberValue(contentValue?.degreesLongitude);
      if (lat !== null && lng !== null) {
        const location: InboundLocation = { lat, lng };
        const name = optionalString(contentValue?.name);
        const address = optionalString(contentValue?.address);
        if (name) location.name = name;
        if (address) location.address = address;
        message.location = location;
      }
      break;
    }
    case 'stickerMessage':
      message.type = 'sticker';
      message.media = createMedia(
        contentValue?.mimetype,
        contentValue?.fileLength,
        null,
        null,
      );
      break;
    case 'reactionMessage':
      message.type = 'reaction';
      message.body = optionalString(contentValue?.text) ?? null;
      message.reactionTargetId =
        optionalString(asObject(contentValue?.key)?.id) ?? null;
      break;
    default:
      message.type = 'unsupported';
  }

  return message;
}

export function normalizeBaileysMessageEdit(
  message: WAMessage,
): InboundMessageEdit | null {
  const content = unwrapContent(message.message);
  const protocol = asObject(asObject(content)?.protocolMessage);
  if (
    numberValue(protocol?.type) !==
    proto.Message.ProtocolMessage.Type.MESSAGE_EDIT
  ) {
    return null;
  }

  const targetId = optionalString(asObject(protocol?.key)?.id);
  const keyObject = asObject(message.key);
  const chatJid =
    optionalString(message.key.remoteJid) ??
    optionalString(keyObject?.remoteJidAlt);
  const fromMe = message.key.fromMe;
  const edited = unwrapContent(protocol?.editedMessage as WAMessage['message']);
  if (!targetId || !chatJid || typeof fromMe !== 'boolean' || !edited) {
    return null;
  }
  const phoneE164 = phoneE164FromKey(chatJid, keyObject, fromMe);

  const contentType = getContentType(edited);
  const value = asObject(edited)?.[contentType ?? ''];
  const editedContent = asObject(value);
  let body: string | null = null;
  let caption: string | null = null;

  if (contentType === 'conversation') {
    const text = asObject(edited)?.conversation;
    if (typeof text !== 'string') return null;
    body = text;
  } else if (contentType === 'extendedTextMessage') {
    const text = editedContent?.text;
    if (typeof text !== 'string') return null;
    body = text;
  } else if (
    contentType === 'imageMessage' ||
    contentType === 'videoMessage' ||
    contentType === 'documentMessage'
  ) {
    const text = editedContent?.caption;
    if (typeof text !== 'string') return null;
    caption = text;
  } else {
    return null;
  }

  return {
    providerMessageId: targetId,
    chatJid,
    phoneE164,
    fromMe,
    body,
    caption,
  };
}

export function normalizeBaileysMessageRevoke(
  message: WAMessage,
): InboundMessageRevoke | null {
  const content = unwrapContent(message.message);
  const protocol = asObject(asObject(content)?.protocolMessage);
  if (
    numberValue(protocol?.type) !== proto.Message.ProtocolMessage.Type.REVOKE
  ) {
    return null;
  }

  const targetId = optionalString(asObject(protocol?.key)?.id);
  const keyObject = asObject(message.key);
  const chatJid =
    optionalString(message.key.remoteJid) ??
    optionalString(keyObject?.remoteJidAlt);
  const fromMe = message.key.fromMe;
  if (!targetId || !chatJid || typeof fromMe !== 'boolean') return null;

  return {
    providerMessageId: targetId,
    chatJid,
    phoneE164: phoneE164FromKey(chatJid, keyObject, fromMe),
    fromMe,
  };
}

export function mapBaileysStatus(
  status: unknown,
): StatusUpdate['status'] | null {
  const value = numberValue(status);
  if (value === 0) return 'error';
  if (value === 2) return 'sent';
  if (value === 3) return 'delivered';
  if (value === 4 || value === 5) return 'read';
  return null;
}
