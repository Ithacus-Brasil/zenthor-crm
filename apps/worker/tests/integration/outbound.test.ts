import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Pool } from 'pg';
import pino from 'pino';
import { FakeChannelProvider } from '../../src/channel/fake-provider.js';
import { replyClientId } from '../../src/jobs/ai-reply.js';
import {
  OutboundSender,
  providerMessageIdFor,
} from '../../src/outbound/sender.js';
import type { OutboundSenderOptions } from '../../src/outbound/sender.js';

type ContactOptions = {
  phoneE164?: string | null;
  waJid?: string | null;
  optOut?: boolean;
};

type MessageOptions = {
  senderKind?: 'user' | 'ai' | 'automation';
  type?:
    'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'sticker';
  body?: string | null;
  caption?: string | null;
  sourceMediaId?: string;
  savedFileId?: string;
  location?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  mediaPath?: string;
  mediaFileName?: string | null;
  mediaMime?: string;
  mediaSize?: number;
  mediaDurationS?: number;
  quotedMessageId?: string | null;
  createdAt?: Date;
};

type OutboundRow = {
  id: string;
  status: string;
  attempts: number;
  error: string | null;
  provider_message_id: string | null;
};

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const pool = new Pool({ connectionString: databaseUrl });
const logger = pino({ level: 'silent' });
const createdChannels: string[] = [];
const createdProductIds: string[] = [];
const createdSavedFileIds: string[] = [];
const contactsByChannel = new Map<string, string[]>();
const senders: OutboundSender[] = [];

function digits(): string {
  return `1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
}

async function createChannel(): Promise<string> {
  const channelId = randomUUID();
  await pool.query(
    `insert into public.channels (id, provider, label, status)
     values ($1, 'baileys', 'Outbound integration', 'connected')`,
    [channelId],
  );
  createdChannels.push(channelId);
  contactsByChannel.set(channelId, []);
  return channelId;
}

async function createContact(
  channelId: string,
  options: ContactOptions = {},
): Promise<{ id: string; phoneE164: string; waJid: string }> {
  const id = randomUUID();
  const phoneDigits = digits();
  const phoneE164 =
    options.phoneE164 === undefined ? `+${phoneDigits}` : options.phoneE164;
  const waJid =
    options.waJid === undefined
      ? `${phoneDigits}@s.whatsapp.net`
      : options.waJid;
  await pool.query(
    `insert into public.contacts (
       id, name, phone_e164, wa_jid, opt_out, assignee_kind
     )
     values ($1, 'Outbound contact', $2, $3, $4, 'none')`,
    [id, phoneE164, waJid, options.optOut ?? false],
  );
  contactsByChannel.get(channelId)?.push(id);
  return { id, phoneE164: phoneE164 ?? '', waJid: waJid ?? '' };
}

async function createConversation(
  channelId: string,
  contactId: string,
): Promise<string> {
  const conversationId = randomUUID();
  await pool.query(
    `insert into public.conversations (id, channel_id, contact_id)
     values ($1, $2, $3)`,
    [conversationId, channelId, contactId],
  );
  return conversationId;
}

async function createProductMedia(): Promise<{
  id: string;
  storagePath: string;
}> {
  const productId = randomUUID();
  const mediaId = randomUUID();
  const storagePath = `products/${productId}/${randomUUID()}.jpg`;
  await pool.query(
    `insert into public.products (id, brand, model)
     values ($1, 'Outbound integration', $2)`,
    [productId, `ZTX-${productId}`],
  );
  createdProductIds.push(productId);
  await pool.query(
    `insert into public.product_media (
       id, product_id, storage_path, mime, kind, position
     )
     values ($1, $2, $3, 'image/jpeg', 'image', 0)`,
    [mediaId, productId, storagePath],
  );
  return { id: mediaId, storagePath };
}

async function createSavedFile(
  sizeBytes: number,
  fileName = 'catalogo-original.pdf',
): Promise<{ id: string; storagePath: string }> {
  const id = randomUUID();
  const extension = fileName.split('.').at(-1) ?? 'bin';
  const storagePath = `${id}.${extension}`;
  await pool.query(
    `insert into public.saved_files (
       id, title, category, kind, storage_path, mime, size_bytes, file_name
     )
     values ($1, 'Catálogo de teste', 'catalog', 'file', $2, 'application/pdf', $3, $4)`,
    [id, storagePath, sizeBytes, fileName],
  );
  createdSavedFileIds.push(id);
  return { id, storagePath };
}

async function createMessage(
  channelId: string,
  conversationId: string,
  options: MessageOptions = {},
): Promise<string> {
  const id = randomUUID();
  if (options.savedFileId) {
    await pool.query(
      `insert into public.messages (
         id, channel_id, conversation_id, direction, sender_kind, type,
         caption, saved_file_id, status, created_at
       )
       values (
         $1, $2, $3, 'out', $4::public.sender_kind, $5::public.message_type,
         $6, $7, 'queued', coalesce($8::timestamptz, pg_catalog.now())
       )`,
      [
        id,
        channelId,
        conversationId,
        options.senderKind ?? 'user',
        options.type ?? 'document',
        options.caption ?? null,
        options.savedFileId,
        options.createdAt ?? null,
      ],
    );
    return id;
  }

  if (options.sourceMediaId) {
    await pool.query(
      `insert into public.messages (
         id, channel_id, conversation_id, direction, sender_kind, type,
         caption, source_media_id, status, created_at
       )
       values (
         $1, $2, $3, 'out', $4::public.sender_kind, $5::public.message_type,
         $6, $7, 'queued', coalesce($8::timestamptz, pg_catalog.now())
       )`,
      [
        id,
        channelId,
        conversationId,
        options.senderKind ?? 'user',
        options.type ?? 'image',
        options.caption ?? null,
        options.sourceMediaId,
        options.createdAt ?? null,
      ],
    );
    return id;
  }

  if (options.mediaPath) {
    await pool.query(
      `insert into public.messages (
       id, channel_id, conversation_id, direction, sender_kind, type,
         body, caption, media_path, media_file_name, media_mime, media_size,
         media_duration_s, media_status, quoted_message_id, status, created_at
       )
       values (
         $1, $2, $3, 'out', $4::public.sender_kind, $5::public.message_type,
         $6, $7, $8, $9, $10, $11, $12, 'ready', $13, 'queued',
         coalesce($14::timestamptz, pg_catalog.now())
       )`,
      [
        id,
        channelId,
        conversationId,
        options.senderKind ?? 'user',
        options.type ?? 'image',
        options.body ?? null,
        options.caption ?? null,
        options.mediaPath,
        options.mediaFileName ?? null,
        options.mediaMime ?? 'application/octet-stream',
        options.mediaSize ?? null,
        options.mediaDurationS ?? null,
        options.quotedMessageId ?? null,
        options.createdAt ?? null,
      ],
    );
    return id;
  }

  if (options.type === 'location') {
    await pool.query(
      `insert into public.messages (
         id, channel_id, conversation_id, direction, sender_kind, type,
         location, status, created_at
       )
       values (
         $1, $2, $3, 'out', $4::public.sender_kind, 'location',
         $5::jsonb, 'queued', coalesce($6::timestamptz, pg_catalog.now())
       )`,
      [
        id,
        channelId,
        conversationId,
        options.senderKind ?? 'user',
        JSON.stringify(options.location ?? null),
        options.createdAt ?? null,
      ],
    );
    return id;
  }

  await pool.query(
    `insert into public.messages (
       id,
       channel_id,
       conversation_id,
       direction,
       sender_kind,
       type,
       body,
       quoted_message_id,
       status,
       created_at
     )
     values (
       $1, $2, $3, 'out', $4::public.sender_kind, $5::public.message_type,
       $6, $7, 'queued', coalesce($8::timestamptz, pg_catalog.now())
     )`,
    [
      id,
      channelId,
      conversationId,
      options.senderKind ?? 'user',
      options.type ?? 'text',
      options.body ?? 'Hello from integration',
      options.quotedMessageId ?? null,
      options.createdAt ?? null,
    ],
  );
  return id;
}

async function createQuotedMessage(
  channelId: string,
  conversationId: string,
  providerMessageId: string | null,
  body: string,
  direction: 'in' | 'out' = 'in',
): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into public.messages (
       id,
       channel_id,
       conversation_id,
       direction,
       sender_kind,
       type,
       body,
       provider_message_id,
       status
     )
     values ($1, $2, $3, $4, $5, 'text', $6, $7, $8)`,
    [
      id,
      channelId,
      conversationId,
      direction,
      direction === 'in' ? 'contact' : 'user',
      body,
      providerMessageId,
      direction === 'in' ? 'received' : 'sent',
    ],
  );
  return id;
}

function createSender(
  channelId: string,
  provider: FakeChannelProvider,
  options: Partial<
    Pick<
      OutboundSenderOptions,
      | 'isConnected'
      | 'now'
      | 'sleep'
      | 'random'
      | 'pollIntervalMs'
      | 'staleSweepIntervalMs'
      | 'maxConcurrentConversations'
      | 'retryDelaysMs'
      | 'supabaseUrl'
      | 'serviceRoleKey'
    >
  > = {},
): OutboundSender {
  const sender = new OutboundSender({
    pool,
    channelId,
    provider,
    logger,
    isConnected: options.isConnected ?? (() => true),
    onFatal: async () => undefined,
    pollIntervalMs: options.pollIntervalMs ?? 2_000,
    staleSweepIntervalMs: options.staleSweepIntervalMs ?? 60_000,
    ...options,
  });
  senders.push(sender);
  return sender;
}

async function readMessage(id: string): Promise<OutboundRow | null> {
  const { rows } = await pool.query<OutboundRow>(
    `select
       id,
       status::text as status,
       attempts,
       error,
       provider_message_id
     from public.messages
     where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

async function waitForMessage(
  id: string,
  predicate: (message: OutboundRow) => boolean,
  timeoutMs = 5_000,
): Promise<OutboundRow> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const message = await readMessage(id);
    if (message && predicate(message)) return message;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Outbound message ${id} did not reach the expected state.`);
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Outbound sender did not reach the expected state.');
}

beforeAll(async () => {
  await pool.query('select 1');
});

afterEach(async () => {
  const runningSenders = senders.splice(0);
  await Promise.all(runningSenders.map((sender) => sender.stop()));

  for (const channelId of createdChannels.splice(0)) {
    await pool.query('delete from public.messages where channel_id = $1', [
      channelId,
    ]);
    await pool.query('delete from public.conversations where channel_id = $1', [
      channelId,
    ]);
    await pool.query('delete from public.contacts where id = any($1::uuid[])', [
      contactsByChannel.get(channelId) ?? [],
    ]);
    contactsByChannel.delete(channelId);
    await pool.query('delete from public.channels where id = $1', [channelId]);
  }

  await pool.query('delete from public.products where id = any($1::uuid[])', [
    createdProductIds.splice(0),
  ]);
  await pool.query(
    'delete from public.saved_files where id = any($1::uuid[])',
    [createdSavedFileIds.splice(0)],
  );
});

afterAll(async () => {
  await pool.end();
});

describe('outbound sender integration', () => {
  it('sends a queued human message promptly with its deterministic id', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const sender = createSender(channelId, provider);
    await sender.start();
    const startedAt = Date.now();
    const messageId = await createMessage(channelId, conversationId);

    const message = await waitForMessage(
      messageId,
      (row) => row.status === 'sent',
      1_000,
    );

    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(message.attempts).toBe(1);
    expect(message.provider_message_id).toBe(providerMessageIdFor(messageId));
    expect(provider.sentMessages).toHaveLength(1);
    expect(provider.sentMessages[0]?.to).toBe(contact.waJid);
    expect(provider.presenceUpdates).toHaveLength(0);
  });

  it('downloads private Storage media and sends it through the provider', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const mediaBuffer = Buffer.from('private image bytes');
    const requests: { url: string; authorization: string | undefined }[] = [];
    const storage = createServer((request, response) => {
      requests.push({
        url: request.url ?? '',
        authorization: request.headers.authorization,
      });
      if (request.headers.authorization !== 'Bearer local-service-role') {
        response.writeHead(401).end();
        return;
      }
      response
        .writeHead(200, {
          'content-length': String(mediaBuffer.length),
          'content-type': 'image/jpeg',
        })
        .end(mediaBuffer);
    });
    await new Promise<void>((resolve, reject) => {
      storage.once('error', reject);
      storage.listen(0, '127.0.0.1', resolve);
    });
    const address = storage.address() as AddressInfo;
    const mediaPath = `${conversationId}/${randomUUID()}.jpg`;
    const messageId = await createMessage(channelId, conversationId, {
      type: 'image',
      mediaPath,
      mediaMime: 'image/jpeg',
      mediaSize: mediaBuffer.length,
      caption: 'Caption from the seller',
    });
    const sender = createSender(channelId, provider, {
      supabaseUrl: `http://127.0.0.1:${address.port}`,
      serviceRoleKey: 'local-service-role',
    });

    try {
      await sender.start();
      await waitForMessage(messageId, (row) => row.status === 'sent');
    } finally {
      await new Promise<void>((resolve, reject) => {
        storage.close((error) => (error ? reject(error) : resolve()));
      });
    }

    expect(requests).toEqual([
      {
        url: `/storage/v1/object/media/${mediaPath}`,
        authorization: 'Bearer local-service-role',
      },
    ]);
    expect(provider.sentMessages).toEqual([
      {
        to: contact.waJid,
        content: {
          type: 'image',
          media: { buffer: mediaBuffer, mimeType: 'image/jpeg' },
          caption: 'Caption from the seller',
        },
        idempotencyKey: providerMessageIdFor(messageId),
        providerMessageId: providerMessageIdFor(messageId),
      },
    ]);
  });

  it('uses the stored original filename when sending a document', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const mediaBuffer = Buffer.from('private document bytes');
    const storage = createServer((_request, response) => {
      response
        .writeHead(200, {
          'content-length': String(mediaBuffer.length),
          'content-type': 'application/pdf',
        })
        .end(mediaBuffer);
    });
    await new Promise<void>((resolve, reject) => {
      storage.once('error', reject);
      storage.listen(0, '127.0.0.1', resolve);
    });
    const address = storage.address() as AddressInfo;
    const messageId = await createMessage(channelId, conversationId, {
      type: 'document',
      mediaPath: `${conversationId}/${randomUUID()}.pdf`,
      mediaFileName: 'contrato-original.pdf',
      mediaMime: 'application/pdf',
      mediaSize: mediaBuffer.length,
    });
    const sender = createSender(channelId, provider, {
      supabaseUrl: `http://127.0.0.1:${address.port}`,
      serviceRoleKey: 'local-service-role',
    });

    try {
      await sender.start();
      await waitForMessage(messageId, (row) => row.status === 'sent');
    } finally {
      await new Promise<void>((resolve, reject) => {
        storage.close((error) => (error ? reject(error) : resolve()));
      });
    }

    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'document',
      media: {
        buffer: mediaBuffer,
        mimeType: 'application/pdf',
        fileName: 'contrato-original.pdf',
      },
    });
  });

  it('sends gallery media from inventory storage with its stored mime', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const sendMessage = provider.sendMessage.bind(provider);
    let sendAttempts = 0;
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        sendAttempts += 1;
        if (sendAttempts === 1) throw new Error('Temporary provider failure.');
        return sendMessage(to, content, options);
      },
    );
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const inventoryMedia = await createProductMedia();
    const mediaBuffer = Buffer.from('gallery-photo-bytes');
    const storageRequests: { method: string; url: string }[] = [];
    const storedObjects = new Map<string, Buffer>();
    const mediaPrefix = '/storage/v1/object/media/';
    const storage = createServer((request, response) => {
      const url = request.url ?? '';
      storageRequests.push({ method: request.method ?? '', url });
      if (
        request.headers.authorization !== 'Bearer local-service-role' ||
        request.headers.apikey !== 'local-service-role'
      ) {
        response.writeHead(401).end();
        return;
      }
      if (
        request.method === 'GET' &&
        url === `/storage/v1/object/inventory/${inventoryMedia.storagePath}`
      ) {
        response
          .writeHead(200, {
            'content-length': String(mediaBuffer.length),
            'content-type': 'image/jpeg',
          })
          .end(mediaBuffer);
        return;
      }
      if (request.method === 'GET' && url.startsWith(mediaPrefix)) {
        const mediaObject = storedObjects.get(
          decodeURIComponent(url.slice(mediaPrefix.length)),
        );
        if (!mediaObject) {
          response.writeHead(404).end();
          return;
        }
        response
          .writeHead(200, {
            'content-length': String(mediaObject.length),
            'content-type': 'image/jpeg',
          })
          .end(mediaObject);
        return;
      }
      if (request.method === 'POST' && url.startsWith(mediaPrefix)) {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        request.on('end', () => {
          storedObjects.set(
            decodeURIComponent(url.slice(mediaPrefix.length)),
            Buffer.concat(chunks),
          );
          response.writeHead(200).end();
        });
        return;
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve, reject) => {
      storage.once('error', reject);
      storage.listen(0, '127.0.0.1', resolve);
    });
    const address = storage.address() as AddressInfo;
    const messageId = await createMessage(channelId, conversationId, {
      sourceMediaId: inventoryMedia.id,
      caption: 'Zenthor ZTX Premium',
    });
    const sender = createSender(channelId, provider, {
      supabaseUrl: `http://127.0.0.1:${address.port}`,
      serviceRoleKey: 'local-service-role',
      pollIntervalMs: 10,
      retryDelaysMs: [10],
    });
    const archivedMediaPath = `${conversationId}/${messageId}.jpg`;

    try {
      await sender.start();
      await waitForMessage(messageId, (row) => row.status === 'sent');
      expect(sendAttempts).toBe(2);

      const { rows } = await pool.query<{
        media_path: string | null;
        media_file_name: string | null;
        media_size: number | string | null;
        source_media_id: string | null;
      }>(
        `select media_path, media_file_name, media_size, source_media_id
         from public.messages
         where id = $1`,
        [messageId],
      );
      expect(rows[0]).toMatchObject({
        media_path: archivedMediaPath,
        media_file_name: inventoryMedia.storagePath.split('/').at(-1),
        source_media_id: inventoryMedia.id,
      });
      expect(Number(rows[0]?.media_size)).toBe(mediaBuffer.length);

      await pool.query('delete from public.product_media where id = $1', [
        inventoryMedia.id,
      ]);
      const { rows: afterDelete } = await pool.query<{
        media_path: string | null;
        source_media_id: string | null;
      }>(
        `select media_path, source_media_id
         from public.messages
         where id = $1`,
        [messageId],
      );
      expect(afterDelete[0]).toEqual({
        media_path: archivedMediaPath,
        source_media_id: null,
      });
      expect(storedObjects.get(archivedMediaPath)).toEqual(mediaBuffer);
    } finally {
      await new Promise<void>((resolve, reject) => {
        storage.close((error) => (error ? reject(error) : resolve()));
      });
    }

    expect(storageRequests).toEqual([
      {
        method: 'GET',
        url: `/storage/v1/object/inventory/${inventoryMedia.storagePath}`,
      },
      {
        method: 'POST',
        url: `/storage/v1/object/media/${archivedMediaPath}`,
      },
      {
        method: 'GET',
        url: `/storage/v1/object/media/${archivedMediaPath}`,
      },
    ]);
    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'image',
      media: {
        buffer: mediaBuffer,
        mimeType: 'image/jpeg',
      },
      caption: 'Zenthor ZTX Premium',
    });
  });

  it('sends saved files from their private bucket and archives them for retries', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const sendMessage = provider.sendMessage.bind(provider);
    let sendAttempts = 0;
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        sendAttempts += 1;
        if (sendAttempts === 1) throw new Error('Temporary provider failure.');
        return sendMessage(to, content, options);
      },
    );
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const mediaBuffer = Buffer.from('%PDF-saved-file-bytes');
    const savedFile = await createSavedFile(
      mediaBuffer.length,
      'catalogo-original.pdf',
    );
    const messageId = await createMessage(channelId, conversationId, {
      savedFileId: savedFile.id,
      type: 'document',
    });
    const archivedMediaPath = `${conversationId}/${messageId}.pdf`;
    const storageRequests: { method: string; url: string }[] = [];
    const storedObjects = new Map<string, Buffer>();
    const storage = createServer((request, response) => {
      const url = request.url ?? '';
      storageRequests.push({ method: request.method ?? '', url });
      if (
        request.headers.authorization !== 'Bearer local-service-role' ||
        request.headers.apikey !== 'local-service-role'
      ) {
        response.writeHead(401).end();
        return;
      }
      if (
        request.method === 'GET' &&
        url === `/storage/v1/object/files/${savedFile.storagePath}`
      ) {
        response
          .writeHead(200, {
            'content-length': String(mediaBuffer.length),
            'content-type': 'application/pdf',
          })
          .end(mediaBuffer);
        return;
      }
      if (
        request.method === 'GET' &&
        url === `/storage/v1/object/media/${archivedMediaPath}`
      ) {
        const archived = storedObjects.get(archivedMediaPath);
        if (!archived) {
          response.writeHead(404).end();
          return;
        }
        response
          .writeHead(200, {
            'content-length': String(archived.length),
            'content-type': 'application/pdf',
          })
          .end(archived);
        return;
      }
      if (
        request.method === 'POST' &&
        url === `/storage/v1/object/media/${archivedMediaPath}`
      ) {
        const chunks: Buffer[] = [];
        request.on('data', (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        request.on('end', () => {
          storedObjects.set(archivedMediaPath, Buffer.concat(chunks));
          response.writeHead(200).end();
        });
        return;
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve, reject) => {
      storage.once('error', reject);
      storage.listen(0, '127.0.0.1', resolve);
    });
    const address = storage.address() as AddressInfo;
    const sender = createSender(channelId, provider, {
      supabaseUrl: `http://127.0.0.1:${address.port}`,
      serviceRoleKey: 'local-service-role',
      pollIntervalMs: 10,
      retryDelaysMs: [10],
    });

    try {
      await sender.start();
      await waitForMessage(messageId, (row) => row.status === 'sent');
    } finally {
      await new Promise<void>((resolve, reject) => {
        storage.close((error) => (error ? reject(error) : resolve()));
      });
    }

    const { rows } = await pool.query<{
      media_path: string | null;
      media_size: number | string | null;
      media_file_name: string | null;
    }>(
      `select media_path, media_size, media_file_name
       from public.messages
       where id = $1`,
      [messageId],
    );
    expect(sendAttempts).toBe(2);
    expect(rows[0]).toEqual({
      media_path: archivedMediaPath,
      media_size: String(mediaBuffer.length),
      media_file_name: 'catalogo-original.pdf',
    });
    expect(storedObjects.get(archivedMediaPath)).toEqual(mediaBuffer);
    expect(storageRequests).toEqual([
      {
        method: 'GET',
        url: `/storage/v1/object/files/${savedFile.storagePath}`,
      },
      {
        method: 'POST',
        url: `/storage/v1/object/media/${archivedMediaPath}`,
      },
      {
        method: 'GET',
        url: `/storage/v1/object/media/${archivedMediaPath}`,
      },
    ]);
    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'document',
      media: {
        buffer: mediaBuffer,
        mimeType: 'application/pdf',
        fileName: 'catalogo-original.pdf',
      },
    });
  });

  it('sends location messages with their saved coordinates', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId, {
      type: 'location',
      location: {
        latitude: -23.55,
        longitude: -46.63,
        name: 'Loja',
        address: 'Centro',
      },
    });
    const sender = createSender(channelId, provider);

    await sender.start();
    await waitForMessage(messageId, (row) => row.status === 'sent');

    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'location',
      latitude: -23.55,
      longitude: -46.63,
      name: 'Loja',
      address: 'Centro',
    });
  });

  it('fails with media_missing when a saved file is deleted before delivery', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const savedFile = await createSavedFile(120);
    const messageId = await createMessage(channelId, conversationId, {
      savedFileId: savedFile.id,
      type: 'document',
    });
    await pool.query('delete from public.saved_files where id = $1', [
      savedFile.id,
    ]);
    const sender = createSender(channelId, provider);

    await sender.start();
    const failed = await waitForMessage(
      messageId,
      (row) => row.status === 'failed',
    );

    expect(failed.error).toBe('media_missing');
    expect(failed.attempts).toBe(1);
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('fails gallery delivery as media_missing after its inventory row is deleted', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const inventoryMedia = await createProductMedia();
    const messageId = await createMessage(channelId, conversationId, {
      sourceMediaId: inventoryMedia.id,
    });
    await pool.query('delete from public.product_media where id = $1', [
      inventoryMedia.id,
    ]);
    const sender = createSender(channelId, provider);

    await sender.start();
    const message = await waitForMessage(
      messageId,
      (row) => row.status === 'failed',
    );

    expect(message.error).toBe('media_missing');
    expect(message.attempts).toBe(1);
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('requeues a send interrupted after provider acceptance without duplicating it', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId);
    let markStarted!: () => void;
    const firstSendStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let releaseFirstSend!: () => void;
    const holdFirstSend = new Promise<void>((resolve) => {
      releaseFirstSend = resolve;
    });
    const send = provider.sendMessage.bind(provider);
    let sendCount = 0;
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        const result = await send(to, content, options);
        if (sendCount++ === 0) {
          markStarted();
          await holdFirstSend;
        }
        return result;
      },
    );
    const firstSender = createSender(channelId, provider);
    await firstSender.start();
    await firstSendStarted;
    const firstStop = firstSender.stop();

    expect((await readMessage(messageId))?.status).toBe('sending');
    await pool.query(
      `select public.requeue_stale_sending($1, interval '0 seconds')`,
      [channelId],
    );

    const secondSender = createSender(channelId, provider);
    await secondSender.start();
    const sent = await waitForMessage(
      messageId,
      (row) => row.status === 'sent',
    );

    expect(sent.attempts).toBe(2);
    expect(provider.sentMessages).toHaveLength(1);
    expect(provider.sentMessages[0]?.providerMessageId).toBe(
      sent.provider_message_id,
    );

    releaseFirstSend();
    await firstStop;
    vi.restoreAllMocks();
  });

  it('retries a transient provider failure and then succeeds', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    provider.failNextSends(1);
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId);
    const sender = createSender(channelId, provider, {
      pollIntervalMs: 20,
      retryDelaysMs: [0, 0, 0, 0],
    });

    await sender.start();
    const message = await waitForMessage(
      messageId,
      (row) => row.status === 'sent',
    );

    expect(message.attempts).toBe(2);
    expect(provider.sentMessages).toHaveLength(1);
  });

  it('marks a message failed after five send attempts', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    provider.failNextSends(5);
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId);
    const sender = createSender(channelId, provider, {
      pollIntervalMs: 20,
      retryDelaysMs: [0, 0, 0, 0],
    });

    await sender.start();
    const message = await waitForMessage(
      messageId,
      (row) => row.status === 'failed',
    );

    expect(message.attempts).toBe(5);
    expect(message.error).toBe('fake send failure');
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('blocks automation for opted-out contacts but allows a human message', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId, { optOut: true });
    const conversationId = await createConversation(channelId, contact.id);
    const automationId = await createMessage(channelId, conversationId, {
      senderKind: 'automation',
      body: 'Automated',
    });
    const humanId = await createMessage(channelId, conversationId, {
      senderKind: 'user',
      body: 'Human reply',
    });
    const sender = createSender(channelId, provider);

    await sender.start();
    const automation = await waitForMessage(
      automationId,
      (row) => row.status === 'failed',
    );
    const human = await waitForMessage(humanId, (row) => row.status === 'sent');

    expect(automation.error).toBe('opt_out');
    expect(provider.sentMessages.map((message) => message.content)).toEqual([
      { type: 'text', text: 'Human reply' },
    ]);
    expect(human.status).toBe('sent');
  });

  it('rechecks opt-out after pacing and skips the provider send', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId, {
      senderKind: 'automation',
      body: 'Paced automation',
    });
    let now = 0;
    let optedOutDuringSleep = false;
    const sender = createSender(channelId, provider, {
      now: () => now,
      sleep: async (delayMs) => {
        now += delayMs;
        if (!optedOutDuringSleep) {
          optedOutDuringSleep = true;
          await pool.query(
            'update public.contacts set opt_out = true where id = $1',
            [contact.id],
          );
        }
      },
      random: () => 0,
    });

    await sender.start();
    const failed = await waitForMessage(
      messageId,
      (row) => row.status === 'failed',
    );

    expect(failed.error).toBe('opt_out');
    expect(optedOutDuringSleep).toBe(true);
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('supersedes a queued second AI bubble after the conversation is paused', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    let typingSleeps = 0;
    let reachedSecondBubble!: () => void;
    let releaseSecondBubble!: () => void;
    const secondBubbleStarted = new Promise<void>((resolve) => {
      reachedSecondBubble = resolve;
    });
    const secondBubbleGate = new Promise<void>((resolve) => {
      releaseSecondBubble = resolve;
    });
    const sender = createSender(channelId, provider, {
      random: () => 0,
      sleep: async (delay) => {
        if (delay === 1500 && ++typingSleeps === 2) {
          reachedSecondBubble();
          await secondBubbleGate;
        }
      },
    });

    try {
      await sender.start();
      const firstId = await createMessage(channelId, conversationId, {
        senderKind: 'ai',
        body: 'Bubble 1',
      });
      const secondId = await createMessage(channelId, conversationId, {
        senderKind: 'ai',
        body: 'Bubble 2',
      });

      await waitForMessage(firstId, (row) => row.status === 'sent');
      await waitForCondition(() => typingSleeps === 2);
      await secondBubbleStarted;
      await pool.query(
        `insert into public.activities (
         contact_id, type, payload, actor_kind, actor_id
         ) values (
           $1, 'ai_paused', jsonb_build_object('conversation_id', $2::text),
           'user', null
         )`,
        [contact.id, conversationId],
      );
      releaseSecondBubble();

      const failed = await waitForMessage(
        secondId,
        (row) => row.status === 'failed' && row.error === 'superseded',
      );

      expect(failed.error).toBe('superseded');
      expect(provider.sentMessages.map(({ content }) => content)).toEqual([
        { type: 'text', text: 'Bubble 1' },
      ]);
    } finally {
      releaseSecondBubble();
    }
  });

  it('does not supersede a queued AI bubble for imported seller history', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const aiMessageId = await createMessage(channelId, conversationId, {
      senderKind: 'ai',
      body: 'AI reply',
    });
    await pool.query(
      `insert into public.messages (
         channel_id, conversation_id, direction, sender_kind, type,
         body, status, imported
       ) values ($1, $2, 'out', 'user', 'text', 'Imported reply', 'sent', true)`,
      [channelId, conversationId],
    );
    const sender = createSender(channelId, provider, {
      sleep: async () => undefined,
    });
    await sender.start();

    await waitForMessage(aiMessageId, (row) => row.status === 'sent');

    expect(provider.sentMessages.map(({ content }) => content)).toEqual([
      { type: 'text', text: 'AI reply' },
    ]);
  });

  it('sends the queued handoff closing while AI is paused', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const { rows: roundRobinRows } = await pool.query<{
      last_user_id: string | null;
      updated_at: Date;
    }>(
      'select last_user_id, updated_at from public.round_robin_state where id = 1',
    );
    const originalRoundRobin = roundRobinRows[0];
    try {
      await pool.query(
        `select *
         from public.handoff_contact($1, 'other', false, null, null, null)`,
        [conversationId],
      );
      const { rows: pauseActivities } = await pool.query<{ count: number }>(
        `select count(*)::integer as count
         from public.activities
         where contact_id = $1
           and type = 'ai_paused'
           and payload ->> 'conversation_id' = $2`,
        [contact.id, conversationId],
      );
      expect(pauseActivities[0]?.count).toBe(0);
      const clientId = replyClientId(randomUUID(), 'handoff');
      const { rows: closingMessages } = await pool.query<{ id: string }>(
        `insert into public.messages (
           conversation_id, channel_id, direction, sender_kind, type,
           body, status, client_id
         ) values ($1, $2, 'out', 'ai', 'text', $3, 'queued', $4)
         returning id`,
        [
          conversationId,
          channelId,
          'Nosso time te chama assim que a loja abrir.',
          clientId,
        ],
      );
      const closingMessageId = closingMessages[0]!.id;
      const sender = createSender(channelId, provider, {
        sleep: async () => undefined,
      });
      await sender.start();

      await waitForMessage(closingMessageId, (row) => row.status === 'sent');

      expect(provider.sentMessages).toHaveLength(1);
    } finally {
      if (originalRoundRobin) {
        await pool.query(
          `update public.round_robin_state
           set last_user_id = $1, updated_at = $2
           where id = 1`,
          [originalRoundRobin.last_user_id, originalRoundRobin.updated_at],
        );
      }
    }
  });

  it('applies composing presence and per-conversation pacing to AI messages', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const createdAt = Date.now();
    const firstId = await createMessage(channelId, conversationId, {
      senderKind: 'ai',
      body: 'A',
      createdAt: new Date(createdAt),
    });
    const secondId = await createMessage(channelId, conversationId, {
      senderKind: 'ai',
      body: 'B',
      createdAt: new Date(createdAt + 1000),
    });
    let now = 0;
    const sendTimes: number[] = [];
    const send = provider.sendMessage.bind(provider);
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        sendTimes.push(now);
        return send(to, content, options);
      },
    );
    const sender = createSender(channelId, provider, {
      now: () => now,
      sleep: async (delayMs) => {
        now += delayMs;
      },
      random: () => 0,
    });

    await sender.start();
    await waitForMessage(firstId, (row) => row.status === 'sent');
    await waitForMessage(secondId, (row) => row.status === 'sent');

    expect(sendTimes).toHaveLength(2);
    expect(sendTimes[1]! - sendTimes[0]!).toBeGreaterThanOrEqual(3_000);
    expect(
      provider.sentMessages.map((message) =>
        message.content.type === 'text' ? message.content.text : '',
      ),
    ).toEqual(['A', 'B']);
    expect(provider.presenceUpdates.map((update) => update.state)).toEqual([
      'composing',
      'paused',
      'composing',
      'paused',
    ]);
  });

  it('keeps paced sends one second apart across conversations', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const sendTimes: number[] = [];
    let now = 0;
    const messageIds: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const contact = await createContact(channelId);
      const conversationId = await createConversation(channelId, contact.id);
      messageIds.push(
        await createMessage(channelId, conversationId, {
          senderKind: 'ai',
          body: `AI ${index}`,
        }),
      );
    }
    const send = provider.sendMessage.bind(provider);
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        sendTimes.push(now);
        return send(to, content, options);
      },
    );
    const sender = createSender(channelId, provider, {
      now: () => now,
      sleep: async (delayMs) => {
        now += delayMs;
      },
      random: () => 0,
    });

    await sender.start();
    await Promise.all(
      messageIds.map((id) =>
        waitForMessage(id, (row) => row.status === 'sent'),
      ),
    );

    expect(sendTimes).toHaveLength(2);
    expect(Math.abs(sendTimes[1]! - sendTimes[0]!)).toBeGreaterThanOrEqual(
      1_000,
    );
  });

  it('sends quoted text with an inbound provider message key', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const quotedId = await createQuotedMessage(
      channelId,
      conversationId,
      'quoted-inbound-id',
      'Original text',
    );
    const messageId = await createMessage(channelId, conversationId, {
      quotedMessageId: quotedId,
      body: 'Reply',
    });
    const sender = createSender(channelId, provider);

    await sender.start();
    await waitForMessage(messageId, (row) => row.status === 'sent');

    expect(provider.sentMessages[0]?.quoted).toEqual({
      key: {
        remoteJid: contact.waJid,
        fromMe: false,
        id: 'quoted-inbound-id',
      },
      message: { conversation: 'Original text' },
    });
  });

  it('marks outbound quote keys as sent by this WhatsApp account', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const quotedId = await createQuotedMessage(
      channelId,
      conversationId,
      'quoted-outbound-id',
      'Original seller text',
      'out',
    );
    const messageId = await createMessage(channelId, conversationId, {
      quotedMessageId: quotedId,
      body: 'Reply',
    });
    const sender = createSender(channelId, provider);

    await sender.start();
    await waitForMessage(messageId, (row) => row.status === 'sent');

    expect(provider.sentMessages[0]?.quoted?.key).toEqual({
      remoteJid: contact.waJid,
      fromMe: true,
      id: 'quoted-outbound-id',
    });
  });

  it('sends without a quote when the referenced message has no provider id', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const quotedId = await createQuotedMessage(
      channelId,
      conversationId,
      null,
      'Message without a provider id',
    );
    const messageId = await createMessage(channelId, conversationId, {
      quotedMessageId: quotedId,
      body: 'Reply',
    });
    const sender = createSender(channelId, provider);

    await sender.start();
    await waitForMessage(messageId, (row) => row.status === 'sent');

    expect(provider.sentMessages[0]?.quoted).toBeUndefined();
    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'text',
      text: 'Reply',
    });
  });

  it('does not quote text from another conversation', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const recipient = await createContact(channelId);
    const conversationId = await createConversation(channelId, recipient.id);
    const otherContact = await createContact(channelId);
    const otherConversationId = await createConversation(
      channelId,
      otherContact.id,
    );
    const quotedId = await createQuotedMessage(
      channelId,
      otherConversationId,
      'cross-conversation-quoted-id',
      'Private text from another conversation',
    );
    const messageId = await createMessage(channelId, conversationId, {
      body: 'Safe reply',
    });
    await pool.query(
      'update public.messages set quoted_message_id = $2 where id = $1',
      [messageId, quotedId],
    );
    const sender = createSender(channelId, provider);

    await sender.start();
    await waitForMessage(messageId, (row) => row.status === 'sent');

    expect(provider.sentMessages[0]?.content).toEqual({
      type: 'text',
      text: 'Safe reply',
    });
    expect(provider.sentMessages[0]?.quoted).toBeUndefined();
  });

  it('processes at most four conversations concurrently', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const messageIds: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const contact = await createContact(channelId);
      const conversationId = await createConversation(channelId, contact.id);
      messageIds.push(
        await createMessage(channelId, conversationId, {
          body: `Concurrent ${index}`,
        }),
      );
    }
    const releases: (() => void)[] = [];
    let activeSends = 0;
    let maxActiveSends = 0;
    const send = provider.sendMessage.bind(provider);
    vi.spyOn(provider, 'sendMessage').mockImplementation(
      async (to, content, options) => {
        const result = await send(to, content, options);
        activeSends += 1;
        maxActiveSends = Math.max(maxActiveSends, activeSends);
        await new Promise<void>((resolve) => {
          releases.push(() => {
            activeSends -= 1;
            resolve();
          });
        });
        return result;
      },
    );
    const sender = createSender(channelId, provider);

    try {
      await sender.start();
      await waitForCondition(() => provider.sentMessages.length === 4);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(provider.sentMessages).toHaveLength(4);

      releases.shift()?.();
      await waitForCondition(() => provider.sentMessages.length === 5);
      releases.splice(0).forEach((release) => release());
      await Promise.all(
        messageIds.map((id) =>
          waitForMessage(id, (message) => message.status === 'sent'),
        ),
      );

      expect(maxActiveSends).toBe(4);
    } finally {
      releases.splice(0).forEach((release) => release());
      vi.restoreAllMocks();
    }
  });

  it('fails unsupported types and messages without a recipient', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const unsupportedContact = await createContact(channelId);
    const unsupportedConversation = await createConversation(
      channelId,
      unsupportedContact.id,
    );
    const unsupportedId = await createMessage(
      channelId,
      unsupportedConversation,
      { type: 'sticker', body: 'sticker payload' },
    );
    const noRecipientContact = await createContact(channelId, {
      phoneE164: null,
      waJid: null,
    });
    const noRecipientConversation = await createConversation(
      channelId,
      noRecipientContact.id,
    );
    const noRecipientId = await createMessage(
      channelId,
      noRecipientConversation,
    );
    const sender = createSender(channelId, provider);

    await sender.start();
    const unsupported = await waitForMessage(
      unsupportedId,
      (row) => row.status === 'failed',
    );
    const noRecipient = await waitForMessage(
      noRecipientId,
      (row) => row.status === 'failed',
    );

    expect(unsupported.error).toBe('unsupported_type');
    expect(noRecipient.error).toBe('no_recipient');
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('does not claim queued messages while disconnected', async () => {
    const channelId = await createChannel();
    const provider = new FakeChannelProvider();
    const contact = await createContact(channelId);
    const conversationId = await createConversation(channelId, contact.id);
    const messageId = await createMessage(channelId, conversationId);
    const sender = createSender(channelId, provider, {
      isConnected: () => false,
    });

    await sender.start();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const message = await readMessage(messageId);

    expect(message?.status).toBe('queued');
    expect(message?.attempts).toBe(0);
    expect(provider.sentMessages).toHaveLength(0);
  });
});
