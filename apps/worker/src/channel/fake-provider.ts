import { Readable } from 'node:stream';
import type {
  ChannelAccountType,
  ChannelEvents,
  ChannelProvider,
  ConnectionState,
  HistoryBatch,
  InboundMessage,
  OutboundMessageEdit,
  OutboundContent,
  OutboundQuote,
  ProviderMediaRef,
  ProviderMessageKey,
  PresenceUpdate,
  StatusUpdate,
} from './types.js';
import { TypedEmitter } from './typed-emitter.js';

function isIndividualChatJid(jid: string): boolean {
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(',')}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export type SentMessage = {
  to: string;
  content: OutboundContent;
  idempotencyKey: string;
  providerMessageId: string;
  quoted?: OutboundQuote;
};

export class FakeChannelProvider implements ChannelProvider {
  readonly sentMessages: SentMessage[] = [];
  readonly editedMessages: {
    to: string;
    providerMessageId: string;
    edit: OutboundMessageEdit;
  }[] = [];
  readonly deletedMessages: { to: string; providerMessageId: string }[] = [];
  readonly reactions: {
    to: string;
    target: ProviderMessageKey;
    emoji: string;
  }[] = [];
  readonly readMessages: { to: string; providerMessageId: string }[] = [];
  readonly presenceUpdates: PresenceUpdate[] = [];
  private readonly events = new TypedEmitter<ChannelEvents>();
  private readonly messageIds = new Map<string, string>();
  private readonly downloadBuffers = new Map<string, Buffer>();
  private defaultDownloadBuffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private connectionState: ConnectionState = 'disconnected';
  private accountType: ChannelAccountType | null = null;
  private connectTimer: NodeJS.Timeout | null = null;
  private registered: boolean;
  private sendsToFail = 0;

  constructor(
    private readonly connectDelayMs = 5000,
    registered = false,
  ) {
    this.registered = registered;
  }

  async isRegistered() {
    return this.registered;
  }

  async connect() {
    if (this.connectionState === 'qr_pending') return;

    const alreadyRegistered = this.registered;
    if (alreadyRegistered) {
      this.setConnectionState('connecting');
    } else {
      this.events.emit('qr', 'zenthor-fake-qr');
      this.setConnectionState('qr_pending');
    }
    this.connectTimer = setTimeout(() => {
      const setConnected = () => {
        this.connectTimer = null;
        this.registered = true;
        this.setConnectionState('connected');
      };
      if (alreadyRegistered) {
        setConnected();
        return;
      }
      this.connectTimer = null;
      this.setConnectionState('connecting');
      this.connectTimer = setTimeout(setConnected, this.connectDelayMs);
    }, this.connectDelayMs);
  }

  async disconnect(options?: { logout?: boolean }) {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    if (options?.logout) this.registered = false;
    this.setConnectionState(options?.logout ? 'logged_out' : 'disconnected');
  }

  async sendMessage(
    to: string,
    content: OutboundContent,
    options: { idempotencyKey: string; quoted?: OutboundQuote },
  ) {
    const existingId = this.messageIds.get(options.idempotencyKey);
    if (existingId) {
      return { providerMessageId: existingId };
    }

    if (this.sendsToFail > 0) {
      this.sendsToFail -= 1;
      throw new Error('fake send failure');
    }

    const providerMessageId = options.idempotencyKey;
    this.messageIds.set(options.idempotencyKey, providerMessageId);
    this.sentMessages.push({
      to,
      content,
      idempotencyKey: options.idempotencyKey,
      providerMessageId,
      ...(options.quoted ? { quoted: options.quoted } : {}),
    });

    return { providerMessageId };
  }

  failNextSends(count: number) {
    this.sendsToFail = Math.max(0, Math.floor(count));
  }

  async editMessage(
    to: string,
    providerMessageId: string,
    edit: OutboundMessageEdit,
  ) {
    this.editedMessages.push({ to, providerMessageId, edit });
    const message = this.sentMessages.find(
      (item) => item.providerMessageId === providerMessageId,
    );
    if (message && edit.type === 'text') {
      message.content = { type: 'text', text: edit.body };
    } else if (
      message &&
      edit.type !== 'text' &&
      message.content.type === edit.type
    ) {
      message.content = {
        ...message.content,
        caption: edit.caption,
      };
    }
  }

  async deleteMessage(to: string, providerMessageId: string) {
    this.deletedMessages.push({ to, providerMessageId });
  }

  async sendReaction(to: string, target: ProviderMessageKey, emoji: string) {
    this.reactions.push({ to, target, emoji });
  }

  async sendPresence(to: string, state: 'composing' | 'paused') {
    const update = { chatId: to, state };
    this.presenceUpdates.push(update);
    this.events.emit('presence', update);
  }

  async markRead(to: string, providerMessageIds: string[]) {
    for (const providerMessageId of providerMessageIds) {
      this.readMessages.push({ to, providerMessageId });
      this.events.emit('status-update', {
        providerMessageId,
        status: 'read',
      });
    }
  }

  async downloadMedia(ref: ProviderMediaRef) {
    const buffer =
      this.downloadBuffers.get(stableJson(ref)) ?? this.defaultDownloadBuffer;
    this.downloadBuffers.delete(stableJson(ref));
    return Readable.from(buffer.length > 0 ? [buffer] : []);
  }

  getStatus() {
    return this.connectionState;
  }

  getPhoneNumber() {
    return null;
  }

  getAccountType() {
    return this.accountType;
  }

  setAccountType(accountType: ChannelAccountType | null) {
    this.accountType = accountType;
  }

  on<K extends keyof ChannelEvents>(
    event: K,
    callback: (payload: ChannelEvents[K]) => void,
  ) {
    this.events.on(event, callback);
  }

  simulateInbound(message: InboundMessage) {
    this.events.emit('message', message);
  }

  simulateMessageEdit(edit: ChannelEvents['message-edit']) {
    this.events.emit('message-edit', edit);
  }

  simulatePresence(update: PresenceUpdate) {
    this.events.emit('presence', update);
  }

  simulateHistory(batch: HistoryBatch) {
    this.events.emit('history', {
      messages: batch.messages.filter((message) =>
        isIndividualChatJid(message.chatJid),
      ),
      contacts: batch.contacts.filter((contact) =>
        isIndividualChatJid(contact.jid),
      ),
      chats: batch.chats.filter((chat) => isIndividualChatJid(chat.jid)),
      ...(batch.progress !== undefined ? { progress: batch.progress } : {}),
    });
  }

  setDownloadBuffer(buffer: Buffer, ref?: ProviderMediaRef) {
    if (ref) {
      this.downloadBuffers.set(stableJson(ref), buffer);
    } else {
      this.defaultDownloadBuffer = buffer;
    }
  }

  simulateStatus(update: StatusUpdate) {
    this.events.emit('status-update', update);
  }

  private setConnectionState(state: ConnectionState) {
    this.connectionState = state;
    this.events.emit('connection', state);
  }
}
