import type { Readable } from 'node:stream';

export type ConnectionState =
  'disconnected' | 'qr_pending' | 'connecting' | 'connected' | 'logged_out';

export type ProviderMediaRef =
  | {
      provider: 'baileys';
      message: Record<string, unknown>;
      key: Record<string, unknown>;
    }
  | { provider: 'fake'; id: string };

export type OutboundMediaRef = {
  buffer?: Buffer;
  fileName?: string;
  mimeType: string;
  storagePath?: string;
  seconds?: number;
  url?: string;
};

export type OutboundContent =
  | { type: 'text'; text: string }
  | {
      type: 'image' | 'video' | 'audio' | 'document';
      media: OutboundMediaRef;
      caption?: string;
    }
  | {
      type: 'location';
      latitude: number;
      longitude: number;
      name?: string;
      address?: string;
    };

export type OutboundQuote = {
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
  };
  message: {
    conversation: string;
  };
};

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'location'
  | 'sticker'
  | 'reaction'
  | 'unsupported';

export type InboundMedia = {
  ref: ProviderMediaRef;
  mime: string;
  size: number | null;
  durationS: number | null;
  fileName: string | null;
};

export type InboundLocation = {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
};

export type AdReferral = {
  title?: string;
  body?: string;
  sourceUrl?: string;
  sourceId?: string;
  sourceType?: string;
  ctwaClid?: string;
  mediaUrl?: string;
};

export type InboundMessage = {
  providerMessageId: string;
  chatJid: string;
  phoneE164: string | null;
  fromMe: boolean;
  status?: 'sent' | 'delivered' | 'read';
  timestamp: Date;
  pushName: string | null;
  type: MessageType;
  body: string | null;
  caption: string | null;
  media?: InboundMedia;
  location?: InboundLocation;
  quotedProviderMessageId: string | null;
  reactionTargetId: string | null;
  adReferral: AdReferral | null;
};

export type StatusUpdate = {
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'error';
};

export type InboundMessageEdit = {
  providerMessageId: string;
  chatJid: string;
  phoneE164: string | null;
  fromMe: boolean;
  body: string | null;
  caption: string | null;
};

export type InboundMessageRevoke = {
  providerMessageId: string;
  chatJid: string;
  phoneE164: string | null;
  fromMe: boolean;
};

export type OutboundMessageEdit =
  | { type: 'text'; body: string }
  | {
      type: 'image';
      caption: string;
      buffer: Buffer;
      mimeType: string;
    }
  | {
      type: 'video';
      caption: string;
      buffer: Buffer;
      mimeType: string;
      seconds?: number;
    }
  | {
      type: 'document';
      caption: string;
      buffer: Buffer;
      mimeType: string;
      fileName: string;
    };

export type ProviderMessageKey = {
  fromMe: boolean;
  id: string;
};

export type PresenceUpdate = {
  chatId: string;
  state: 'composing' | 'paused';
};

export type ChannelAccountType = 'business' | 'personal';

export type HistoryBatch = {
  messages: InboundMessage[];
  contacts: { jid: string; name: string }[];
  chats: { jid: string; unreadCount: number | null }[];
  progress?: number | null;
};

export type ChannelEvents = {
  qr: string;
  error: string;
  message: InboundMessage;
  'message-edit': InboundMessageEdit;
  'message-revoke': InboundMessageRevoke;
  'status-update': StatusUpdate;
  presence: PresenceUpdate;
  history: HistoryBatch;
  connection: ConnectionState;
};

export interface ChannelProvider {
  isRegistered(): Promise<boolean>;
  connect(): Promise<void>;
  disconnect(options?: { logout?: boolean }): Promise<void>;
  getPhoneNumber(): string | null;
  getAccountType(): ChannelAccountType | null;
  sendMessage(
    to: string,
    content: OutboundContent,
    options: { idempotencyKey: string; quoted?: OutboundQuote },
  ): Promise<{ providerMessageId: string }>;
  editMessage(
    to: string,
    providerMessageId: string,
    edit: OutboundMessageEdit,
  ): Promise<void>;
  deleteMessage(to: string, providerMessageId: string): Promise<void>;
  sendReaction(
    to: string,
    target: ProviderMessageKey,
    emoji: string,
  ): Promise<void>;
  sendPresence(to: string, state: 'composing' | 'paused'): Promise<void>;
  markRead(to: string, providerMessageIds: string[]): Promise<void>;
  downloadMedia(ref: ProviderMediaRef): Promise<Readable>;
  getStatus(): ConnectionState;
  on<K extends keyof ChannelEvents>(
    event: K,
    callback: (payload: ChannelEvents[K]) => void,
  ): void;
}
