import type { Readable } from 'node:stream';

export type ConnectionState =
  'disconnected' | 'qr_pending' | 'connecting' | 'connected' | 'logged_out';

export type ProviderMediaRef = {
  buffer?: Buffer;
  fileName?: string;
  mimeType: string;
  storagePath?: string;
  url?: string;
};

export type OutboundContent =
  | { type: 'text'; text: string }
  | {
      type: 'image' | 'video' | 'audio' | 'document';
      media: ProviderMediaRef;
      caption?: string;
    }
  | {
      type: 'location';
      latitude: number;
      longitude: number;
      name?: string;
      address?: string;
    };

export type InboundMessage = {
  providerMessageId: string;
  from: string;
  to: string;
  content: OutboundContent;
  timestamp: Date;
};

export type StatusUpdate = {
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: Date;
  error?: string;
};

export type PresenceUpdate = {
  chatId: string;
  state: 'composing' | 'paused';
};

export type HistoryUpdate = {
  chatId: string;
  messages: InboundMessage[];
  isLatest: boolean;
};

export type ChannelEvents = {
  qr: string;
  error: string;
  message: InboundMessage;
  'status-update': StatusUpdate;
  presence: PresenceUpdate;
  history: HistoryUpdate;
  connection: ConnectionState;
};

export interface ChannelProvider {
  isRegistered(): Promise<boolean>;
  connect(): Promise<void>;
  disconnect(options?: { logout?: boolean }): Promise<void>;
  getPhoneNumber(): string | null;
  sendMessage(
    to: string,
    content: OutboundContent,
    options: { idempotencyKey: string },
  ): Promise<{ providerMessageId: string }>;
  editMessage(
    to: string,
    providerMessageId: string,
    newText: string,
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
