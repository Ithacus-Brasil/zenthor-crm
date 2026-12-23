import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { Pool } from 'pg';
import type {
  ConnectionState,
  HistoryBatch,
  InboundMessage,
  InboundMessageEdit,
  OutboundMessageEdit,
} from './channel/types.js';

export type WorkerHealthState = {
  hasLock: boolean;
  lastBeatAt: Date | null;
  channelStatus: ConnectionState | null;
};

export type FakeProviderEditCapture = {
  to: string;
  providerMessageId: string;
  edit: OutboundMessageEdit;
};

export type WorkerHealthServerOptions = {
  pool: Pool;
  workerId: string;
  port: number;
  heartbeatIntervalMs: number;
  state: () => WorkerHealthState;
  appEnv?: 'local' | 'staging' | 'production';
  providerType?: 'fake' | 'baileys';
  onDevInbound?: (
    message: InboundMessage,
    mediaBuffer?: Buffer,
  ) => boolean | Promise<boolean>;
  onDevHistory?: (batch: HistoryBatch) => boolean | Promise<boolean>;
  onDevInboundEdit?: (edit: InboundMessageEdit) => boolean | Promise<boolean>;
  onDevProviderEdits?: () => readonly FakeProviderEditCapture[] | null;
};

const MAX_DEV_INBOUND_BYTES = 90 * 1024 * 1024;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseDevHistory(value: unknown): HistoryBatch | null {
  if (
    !isObject(value) ||
    !Array.isArray(value.messages) ||
    !Array.isArray(value.contacts) ||
    !Array.isArray(value.chats)
  ) {
    return null;
  }

  const messages: InboundMessage[] = [];
  for (const message of value.messages) {
    if (
      !isObject(message) ||
      typeof message.providerMessageId !== 'string' ||
      typeof message.chatJid !== 'string' ||
      typeof message.fromMe !== 'boolean' ||
      typeof message.timestamp !== 'string'
    ) {
      return null;
    }
    const timestamp = new Date(message.timestamp);
    if (!Number.isFinite(timestamp.getTime())) return null;
    messages.push({ ...message, timestamp } as unknown as InboundMessage);
  }

  const contacts = value.contacts;
  if (
    !contacts.every(
      (contact) =>
        isObject(contact) &&
        typeof contact.jid === 'string' &&
        typeof contact.name === 'string',
    )
  ) {
    return null;
  }

  const chats = value.chats;
  if (
    !chats.every(
      (chat) =>
        isObject(chat) &&
        typeof chat.jid === 'string' &&
        (chat.unreadCount === null ||
          (typeof chat.unreadCount === 'number' &&
            Number.isFinite(chat.unreadCount))),
    )
  ) {
    return null;
  }

  return {
    messages,
    contacts: contacts as HistoryBatch['contacts'],
    chats: chats as HistoryBatch['chats'],
  };
}

export class WorkerHealthServer {
  private server: Server | null = null;
  private startPromise: Promise<void> | null = null;
  private stopPromise: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly options: WorkerHealthServerOptions) {}

  async start(): Promise<void> {
    if (this.stopped) return;
    if (this.startPromise) return this.startPromise;

    const server = createServer((request, response) => {
      if (
        request.method === 'POST' &&
        request.url === '/dev/inbound' &&
        this.options.appEnv === 'local' &&
        this.options.providerType === 'fake' &&
        this.options.onDevInbound
      ) {
        void this.receiveDevInbound(request, response);
        return;
      }

      if (
        request.method === 'POST' &&
        request.url === '/dev/inbound-edit' &&
        this.options.appEnv === 'local' &&
        this.options.providerType === 'fake' &&
        this.options.onDevInboundEdit
      ) {
        void this.receiveDevInboundEdit(request, response);
        return;
      }

      if (
        request.method === 'POST' &&
        request.url === '/dev/history' &&
        this.options.appEnv === 'local' &&
        this.options.providerType === 'fake' &&
        this.options.onDevHistory
      ) {
        void this.receiveDevHistory(request, response);
        return;
      }

      if (
        request.method === 'GET' &&
        request.url === '/dev/provider-edits' &&
        this.options.appEnv === 'local' &&
        this.options.providerType === 'fake' &&
        this.options.onDevProviderEdits
      ) {
        const edits = this.options.onDevProviderEdits();
        if (!edits) {
          response.writeHead(503).end();
          return;
        }
        response.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
        });
        response.end(JSON.stringify({ edits }));
        return;
      }

      if (request.method !== 'GET' || request.url !== '/health') {
        response.writeHead(404).end();
        return;
      }

      void this.respond(response);
    });
    this.server = server;

    this.startPromise = new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.removeListener('listening', onListening);
        if (this.server === server) this.server = null;
        this.startPromise = null;
        reject(error);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve();
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(this.options.port, '0.0.0.0');
    });

    return this.startPromise;
  }

  async stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;

    this.stopped = true;
    const server = this.server;
    if (!server) return;

    this.stopPromise = (async () => {
      try {
        await this.startPromise;
      } catch {
        return;
      }

      if (!server.listening) return;

      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });

      if (this.server === server) this.server = null;
    })();

    return this.stopPromise;
  }

  private async respond(response: ServerResponse): Promise<void> {
    const state = this.options.state();
    let databaseReachable = false;

    try {
      await this.options.pool.query('select 1');
      databaseReachable = true;
    } catch {
      databaseReachable = false;
    }

    const beatAgeMs = state.lastBeatAt
      ? Date.now() - state.lastBeatAt.getTime()
      : Number.POSITIVE_INFINITY;
    const healthy =
      databaseReachable &&
      beatAgeMs >= 0 &&
      beatAgeMs < this.options.heartbeatIntervalMs * 2;
    const body = JSON.stringify({
      status: healthy ? 'ok' : 'unhealthy',
      workerId: this.options.workerId,
      hasLock: state.hasLock,
      lastBeatAt: state.lastBeatAt?.toISOString() ?? null,
      channelStatus: state.channelStatus,
    });

    response.writeHead(healthy ? 200 : 503, {
      'Content-Type': 'application/json; charset=utf-8',
    });
    response.end(body);
  }

  private async receiveDevInbound(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_DEV_INBOUND_BYTES) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }

      const payload = JSON.parse(
        Buffer.concat(chunks, size).toString('utf8'),
      ) as Record<string, unknown>;
      const { mediaBase64, ...messageValue } = payload;
      if (
        typeof messageValue.providerMessageId !== 'string' ||
        typeof messageValue.chatJid !== 'string' ||
        typeof messageValue.fromMe !== 'boolean' ||
        typeof messageValue.timestamp !== 'string' ||
        typeof messageValue.type !== 'string' ||
        (mediaBase64 !== undefined && typeof mediaBase64 !== 'string')
      ) {
        response.writeHead(400).end();
        return;
      }

      const timestamp = new Date(messageValue.timestamp);
      if (!Number.isFinite(timestamp.getTime())) {
        response.writeHead(400).end();
        return;
      }

      const message = {
        ...messageValue,
        timestamp,
      } as unknown as InboundMessage;
      const mediaBuffer =
        typeof mediaBase64 === 'string'
          ? Buffer.from(mediaBase64, 'base64')
          : undefined;
      const accepted = await this.options.onDevInbound?.(message, mediaBuffer);
      if (!accepted) {
        response.writeHead(503).end();
        return;
      }

      response.writeHead(202, {
        'Content-Type': 'application/json; charset=utf-8',
      });
      response.end(JSON.stringify({ accepted: true }));
    } catch {
      if (!response.headersSent) response.writeHead(400);
      response.end();
    }
  }

  private async receiveDevHistory(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_DEV_INBOUND_BYTES) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }

      const payload = parseDevHistory(
        JSON.parse(Buffer.concat(chunks, size).toString('utf8')) as unknown,
      );
      if (!payload) {
        response.writeHead(400).end();
        return;
      }
      const accepted = await this.options.onDevHistory?.(payload);
      if (!accepted) {
        response.writeHead(503).end();
        return;
      }
      response.writeHead(202, {
        'Content-Type': 'application/json; charset=utf-8',
      });
      response.end(JSON.stringify({ accepted: true }));
    } catch {
      if (!response.headersSent) response.writeHead(400);
      response.end();
    }
  }

  private async receiveDevInboundEdit(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 16_384) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(buffer);
      }

      const payload = JSON.parse(
        Buffer.concat(chunks, size).toString('utf8'),
      ) as Record<string, unknown>;
      const phoneE164 = payload.phoneE164 ?? null;
      if (
        typeof payload.providerMessageId !== 'string' ||
        typeof payload.chatJid !== 'string' ||
        (phoneE164 !== null && typeof phoneE164 !== 'string') ||
        typeof payload.fromMe !== 'boolean' ||
        (payload.body !== null && typeof payload.body !== 'string') ||
        (payload.caption !== null && typeof payload.caption !== 'string') ||
        (payload.body === null && payload.caption === null)
      ) {
        response.writeHead(400).end();
        return;
      }

      const edit: InboundMessageEdit = {
        providerMessageId: payload.providerMessageId,
        chatJid: payload.chatJid,
        phoneE164: phoneE164 as string | null,
        fromMe: payload.fromMe,
        body: payload.body as string | null,
        caption: payload.caption as string | null,
      };
      const accepted = await this.options.onDevInboundEdit?.(edit);
      if (!accepted) {
        response.writeHead(503).end();
        return;
      }
      response.writeHead(202, {
        'Content-Type': 'application/json; charset=utf-8',
      });
      response.end(JSON.stringify({ accepted: true }));
    } catch {
      if (!response.headersSent) response.writeHead(400);
      response.end();
    }
  }
}
