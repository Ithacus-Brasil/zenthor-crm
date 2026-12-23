import makeWASocket, {
  BufferJSON,
  DEFAULT_CONNECTION_CONFIG,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  isWABusinessPlatform,
  makeCacheableSignalKeyStore,
  proto,
  type AnyMessageContent,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import type { Readable } from 'node:stream';
import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { NotImplementedError } from '../not-implemented-error.js';
import { TypedEmitter } from '../typed-emitter.js';
import type {
  ChannelEvents,
  ChannelProvider,
  ConnectionState,
  OutboundContent,
  OutboundMessageEdit,
  OutboundQuote,
  ProviderMediaRef,
  ProviderMessageKey,
} from '../types.js';
import { usePostgresAuthState as createPostgresAuthState } from './auth-state.js';
import { mapConnectionUpdate } from './connection-update.js';
import {
  isBaileysProtocolMessage,
  mapBaileysStatus,
  normalizeBaileysHistory,
  normalizeBaileysMessageEdit,
  normalizeBaileysMessageRevoke,
  normalizeBaileysMessage,
} from './normalize.js';
import { createPresenceSubscriptionThrottle } from './presence-subscriptions.js';
import { computeReconnectDelay } from './reconnect-backoff.js';
import { resolveBaileysVersion } from './version.js';
import { validateBaileysMediaPath } from './media-ref.js';

export function remapPtvMessage(
  message: WAMessage['message'],
): WAMessage['message'] {
  if (!message || typeof message !== 'object') return message;
  const content = message as Record<string, unknown>;
  const ptvMessage = content.ptvMessage;
  if (ptvMessage && typeof ptvMessage === 'object') {
    const { ptvMessage: videoMessage, ...rest } = content;
    return { ...rest, videoMessage } as WAMessage['message'];
  }

  for (const wrapper of [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
  ]) {
    const wrapped = content[wrapper];
    if (!wrapped || typeof wrapped !== 'object' || !('message' in wrapped)) {
      continue;
    }
    const wrappedContent = wrapped as Record<string, unknown>;
    if (!wrappedContent.message || typeof wrappedContent.message !== 'object') {
      continue;
    }
    return {
      ...content,
      [wrapper]: {
        ...wrappedContent,
        message: remapPtvMessage(
          wrappedContent.message as WAMessage['message'],
        ),
      },
    } as WAMessage['message'];
  }

  return message;
}

type BaileysAuthState = Awaited<ReturnType<typeof createPostgresAuthState>>;

export async function getOutboundMessageForRetry(
  pool: Pool,
  channelId: string,
  providerMessageId: string | undefined,
): Promise<NonNullable<WAMessage['message']> | undefined> {
  if (!providerMessageId) return undefined;

  const { rows } = await pool.query<{
    type: string;
    body: string | null;
    caption: string | null;
  }>(
    `select type::text as type, body, caption
     from public.messages
     where channel_id = $1
       and provider_message_id = $2
       and direction = 'out'
     limit 1`,
    [channelId, providerMessageId],
  );
  const row = rows[0];
  if (!row || row.type !== 'text') return undefined;

  const conversation = row.body ?? row.caption;
  return conversation === null ? undefined : { conversation };
}

export function attachBaileysInboundEvents(
  socketEvents: WASocket['ev'],
  events: TypedEmitter<ChannelEvents>,
  logger: Pick<Logger, 'debug'>,
  onInboundChat?: (chatId: string) => void,
): void {
  socketEvents.on('messages.upsert', ({ messages }) => {
    for (const message of messages) {
      const edit = normalizeBaileysMessageEdit(message);
      if (edit) {
        events.emit('message-edit', edit);
        continue;
      }
      const revoke = normalizeBaileysMessageRevoke(message);
      if (revoke) {
        events.emit('message-revoke', revoke);
        continue;
      }
      if (isBaileysProtocolMessage(message)) {
        logger.debug(
          { providerMessageId: message.key.id },
          'Ignoring WhatsApp protocol message',
        );
      }
      const normalized = normalizeBaileysMessage(message);
      if (normalized) {
        if (!normalized.fromMe) onInboundChat?.(normalized.chatJid);
        events.emit('message', normalized);
      }
    }
  });
  socketEvents.on('presence.update', ({ id, presences }) => {
    const state = Object.values(presences).some(
      (presence) => presence.lastKnownPresence === 'composing',
    )
      ? 'composing'
      : 'paused';
    events.emit('presence', { chatId: id, state });
  });
  socketEvents.on(
    'messaging-history.set',
    ({ chats, contacts, messages, progress }) => {
      events.emit(
        'history',
        normalizeBaileysHistory({
          chats,
          contacts,
          messages,
          progress,
        }),
      );
    },
  );
  socketEvents.on('messages.update', (updates) => {
    for (const { key, update } of updates) {
      if (!key.fromMe || !key.id) continue;
      const status = mapBaileysStatus(update.status);
      if (status) {
        events.emit('status-update', {
          providerMessageId: key.id,
          status,
        });
      }
    }
  });
  socketEvents.on('message-receipt.update', (updates) => {
    for (const { key, receipt } of updates) {
      if (!key.fromMe || !key.id) continue;
      const statusCode =
        receipt.playedTimestamp != null
          ? 5
          : receipt.readTimestamp != null
            ? 4
            : receipt.receiptTimestamp != null
              ? 3
              : null;
      const status = mapBaileysStatus(statusCode);
      if (status) {
        events.emit('status-update', {
          providerMessageId: key.id,
          status,
        });
      }
    }
  });
}

export type BaileysProviderOptions = {
  pool: Pool;
  channelId: string;
  logger: Logger;
  waVersion?: string;
  syncFullHistory?: boolean;
};

export class BaileysProvider implements ChannelProvider {
  private readonly events = new TypedEmitter<ChannelEvents>();
  private readonly subscribeToPresence = createPresenceSubscriptionThrottle(
    (chatId) =>
      this.socket ? this.socket.presenceSubscribe(chatId) : Promise.resolve(),
    {
      onError: (error) => {
        this.options.logger.warn(
          { err: error },
          'Unable to subscribe to WhatsApp contact presence',
        );
      },
    },
  );
  private authState: BaileysAuthState | null = null;
  private socket: WASocket | null = null;
  private connectionState: ConnectionState = 'disconnected';
  private reconnectTimer: NodeJS.Timeout | null = null;
  private socketOpening: Promise<void> | null = null;
  private reconnectAttempt = 0;
  private stopping = false;

  constructor(private readonly options: BaileysProviderOptions) {}

  async isRegistered(): Promise<boolean> {
    const authState = await this.ensureAuthState();
    return authState.isRegistered();
  }

  async connect(): Promise<void> {
    this.stopping = false;
    this.clearReconnectTimer();
    if (this.socket) return;

    const authState = await this.ensureAuthState();
    await this.openSocket(authState);
  }

  async disconnect(options?: { logout?: boolean }): Promise<void> {
    if (options?.logout && !this.socket?.ws.isOpen) {
      throw new Error(
        'WhatsApp offline: não foi possível desconectar o aparelho. Tente novamente quando estiver conectado.',
      );
    }

    this.stopping = true;
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;

    const authState = options?.logout
      ? await this.ensureAuthState()
      : this.authState;
    const socket = this.socket;
    this.socket = null;

    if (options?.logout) {
      try {
        if (socket) await socket.logout();
      } finally {
        try {
          await authState?.clear();
        } finally {
          this.authState = null;
          this.setConnectionState('logged_out');
        }
      }
      return;
    }

    socket?.end(undefined);
    this.setConnectionState('disconnected');
  }

  getPhoneNumber(): string | null {
    const id = this.socket?.user?.id;
    if (!id) return null;

    const phone = id.split('@')[0]?.split(':')[0];
    return phone ? `+${phone}` : null;
  }

  getAccountType(): 'business' | 'personal' | null {
    const platform = this.authState?.state.creds.platform;
    if (!platform) return null;
    return isWABusinessPlatform(platform) ? 'business' : 'personal';
  }

  async sendMessage(
    to: string,
    content: OutboundContent,
    options: { idempotencyKey: string; quoted?: OutboundQuote },
  ): Promise<{ providerMessageId: string }> {
    const socket = this.socket;
    if (!socket || this.connectionState !== 'connected') {
      throw new Error('WhatsApp is not connected to send messages.');
    }
    let baileysContent: AnyMessageContent;
    switch (content.type) {
      case 'text':
        baileysContent = { text: content.text };
        break;
      case 'image':
      case 'video':
      case 'document':
        if (!content.media.buffer) throw new Error('missing_media_buffer');
        baileysContent = {
          [content.type]: content.media.buffer,
          mimetype: content.media.mimeType,
          ...(content.caption ? { caption: content.caption } : {}),
          ...(content.type === 'document' && content.media.fileName
            ? { fileName: content.media.fileName }
            : {}),
        } as AnyMessageContent;
        break;
      case 'audio':
        if (!content.media.buffer) throw new Error('missing_media_buffer');
        baileysContent = {
          audio: content.media.buffer,
          mimetype: content.media.mimeType,
          ptt: true,
          seconds: content.media.seconds ?? 0,
        };
        break;
      case 'location':
        baileysContent = {
          location: {
            degreesLatitude: content.latitude,
            degreesLongitude: content.longitude,
            ...(content.name ? { name: content.name } : {}),
            ...(content.address ? { address: content.address } : {}),
          },
        };
        break;
    }

    const sent = await socket.sendMessage(to, baileysContent, {
      messageId: options.idempotencyKey,
      ...(options.quoted ? { quoted: options.quoted as WAMessage } : {}),
    });
    const providerMessageId = sent?.key.id;
    if (!providerMessageId) {
      throw new Error('WhatsApp did not return a provider message id.');
    }
    if (providerMessageId !== options.idempotencyKey) {
      throw new Error('WhatsApp did not preserve the requested message id.');
    }
    return { providerMessageId };
  }

  async editMessage(
    to: string,
    providerMessageId: string,
    edit: OutboundMessageEdit,
  ): Promise<void> {
    const socket = this.socket;
    if (!socket || this.connectionState !== 'connected') {
      throw new Error('WhatsApp is not connected to edit messages.');
    }

    const key = { remoteJid: to, fromMe: true, id: providerMessageId };
    if (edit.type === 'text') {
      await socket.sendMessage(to, {
        text: edit.body,
        edit: key,
      });
      return;
    }

    if (edit.type === 'image') {
      await socket.sendMessage(to, {
        image: edit.buffer,
        mimetype: edit.mimeType,
        caption: edit.caption,
        edit: key,
      });
      return;
    }
    if (edit.type === 'video') {
      await socket.sendMessage(to, {
        video: edit.buffer,
        mimetype: edit.mimeType,
        caption: edit.caption,
        ...(edit.seconds !== undefined ? { seconds: edit.seconds } : {}),
        edit: key,
      });
      return;
    }
    await socket.sendMessage(to, {
      document: edit.buffer,
      mimetype: edit.mimeType,
      fileName: edit.fileName,
      caption: edit.caption,
      edit: key,
    });
  }

  async deleteMessage(to: string, providerMessageId: string): Promise<void> {
    const socket = this.socket;
    if (!socket || this.connectionState !== 'connected') {
      throw new Error('WhatsApp is not connected to delete messages.');
    }

    await socket.sendMessage(to, {
      delete: { remoteJid: to, fromMe: true, id: providerMessageId },
    });
  }

  async sendReaction(
    to: string,
    target: ProviderMessageKey,
    emoji: string,
  ): Promise<void> {
    const socket = this.socket;
    if (!socket || this.connectionState !== 'connected') {
      throw new Error('WhatsApp is not connected to react to messages.');
    }

    await socket.sendMessage(to, {
      react: {
        text: emoji,
        key: { remoteJid: to, fromMe: target.fromMe, id: target.id },
      },
    });
  }

  async sendPresence(to: string, state: 'composing' | 'paused'): Promise<void> {
    const socket = this.socket;
    if (!socket || this.connectionState !== 'connected') {
      throw new Error('WhatsApp is not connected to send presence.');
    }
    await socket.sendPresenceUpdate(state, to);
  }

  async markRead(_to: string, _providerMessageIds: string[]): Promise<void> {
    throw new NotImplementedError('T4.4/T4.6');
  }

  async downloadMedia(ref: ProviderMediaRef): Promise<Readable> {
    const socket = this.socket;
    if (!socket)
      throw new Error('WhatsApp is not connected to download media.');
    if (ref.provider !== 'baileys') {
      throw new Error('Invalid Baileys media reference.');
    }

    const message = remapPtvMessage(
      JSON.parse(
        JSON.stringify(ref.message),
        BufferJSON.reviver,
      ) as WAMessage['message'],
    );
    validateBaileysMediaPath(message);
    const key = JSON.parse(
      JSON.stringify(ref.key),
      BufferJSON.reviver,
    ) as WAMessage['key'];

    return downloadMediaMessage(
      { message, key } as WAMessage,
      'stream',
      {},
      {
        reuploadRequest: socket.updateMediaMessage,
        logger: this.options.logger,
      },
    );
  }

  getStatus(): ConnectionState {
    return this.connectionState;
  }

  on<K extends keyof ChannelEvents>(
    event: K,
    callback: (payload: ChannelEvents[K]) => void,
  ): void {
    this.events.on(event, callback);
  }

  private async ensureAuthState(): Promise<BaileysAuthState> {
    this.authState ??= await createPostgresAuthState(
      this.options.pool,
      this.options.channelId,
    );
    return this.authState;
  }

  private openSocket(authState: BaileysAuthState): Promise<void> {
    if (this.socket) return Promise.resolve();
    if (this.socketOpening) return this.socketOpening;

    const opening = this.createSocket(authState).finally(() => {
      if (this.socketOpening === opening) this.socketOpening = null;
    });
    this.socketOpening = opening;
    return opening;
  }

  private async createSocket(authState: BaileysAuthState): Promise<void> {
    const resolvedVersion = await resolveBaileysVersion({
      override: this.options.waVersion,
      bundled: DEFAULT_CONNECTION_CONFIG.version,
      fetchLatest: async (timeoutMs) => {
        const result = await fetchLatestBaileysVersion({ timeout: timeoutMs });
        if (result.error) throw result.error;
        return result.version;
      },
    });
    this.options.logger.info(
      {
        version: resolvedVersion.version,
        source: resolvedVersion.source,
      },
      'Resolved WhatsApp Web version',
    );
    if (this.stopping) return;

    const logger = this.options.logger.child(
      { component: 'baileys' },
      { level: 'warn' },
    );
    const socket = makeWASocket({
      auth: {
        creds: authState.state.creds,
        keys: makeCacheableSignalKeyStore(authState.state.keys, logger),
      },
      browser: ['Zenthor CRM', 'Chrome', '1.0.0'],
      logger,
      getMessage: async (key) =>
        getOutboundMessageForRetry(
          this.options.pool,
          this.options.channelId,
          key.id ?? undefined,
        ),
      markOnlineOnConnect: false,
      syncFullHistory: this.options.syncFullHistory ?? false,
      version: resolvedVersion.version,
    });
    this.socket = socket;

    socket.ev.on('creds.update', () => {
      void authState.saveCreds().catch((error: unknown) => {
        this.reportError(error, 'Unable to save WhatsApp credentials');
      });
    });
    socket.ev.on('connection.update', (update) => {
      void this.handleConnectionUpdate(socket, authState, update).catch(
        (error: unknown) => {
          this.reportError(
            error,
            'Unable to process WhatsApp connection update',
          );
        },
      );
    });
    attachBaileysInboundEvents(
      socket.ev,
      this.events,
      this.options.logger,
      (chatId) => this.subscribeToPresence(chatId),
    );
  }

  private async handleConnectionUpdate(
    socket: WASocket,
    authState: BaileysAuthState,
    update: Parameters<typeof mapConnectionUpdate>[0],
  ): Promise<void> {
    if (this.socket !== socket) return;

    const result = mapConnectionUpdate(update, {
      isRegistered: await authState.isRegistered(),
      currentStatus: this.connectionState,
    });

    if (result.qr) this.events.emit('qr', result.qr);
    if (result.clearAuth) {
      await authState.clear();
      this.authState = null;
    }

    if (result.status === 'connected') this.reconnectAttempt = 0;
    if (update.connection === 'close') this.socket = null;
    this.setConnectionState(result.status);

    const disconnectError = update.lastDisconnect?.error;
    if (disconnectError) {
      this.events.emit(
        'error',
        disconnectError instanceof Error
          ? disconnectError.message
          : String(disconnectError),
      );
    }

    if (result.shouldReconnect && !this.stopping) {
      this.scheduleReconnect(result.reconnectImmediately);
    }

    if (result.status === 'logged_out') {
      this.reconnectAttempt = 0;
      this.clearReconnectTimer();
    }

    if (update.connection === 'close' && !result.shouldReconnect) {
      this.socket = null;
    }

    if (result.clearAuth && update.lastDisconnect?.error) {
      this.options.logger.warn(
        { statusCode: DisconnectReason.loggedOut },
        'WhatsApp session logged out',
      );
    }
  }

  private scheduleReconnect(immediate = false): void {
    if (this.stopping || this.reconnectTimer) return;

    this.reconnectAttempt += 1;
    const delayMs = immediate
      ? 0
      : computeReconnectDelay(this.reconnectAttempt);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.stopping) return;

      void this.ensureAuthState()
        .then((authState) => this.openSocket(authState))
        .catch((error: unknown) => {
          this.reportError(error, 'Unable to reconnect WhatsApp');
          this.scheduleReconnect();
        });
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private setConnectionState(status: ConnectionState): void {
    this.connectionState = status;
    this.events.emit('connection', status);
  }

  private reportError(error: unknown, message: string): void {
    const text = error instanceof Error ? error.message : String(error);
    this.options.logger.error({ err: error }, message);
    this.events.emit('error', text);
  }
}
