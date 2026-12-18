import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { expect, it, vi } from 'vitest';
import { WorkerHealthServer } from './health.js';
import type { HistoryBatch } from './channel/types.js';

async function reservePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => {
    probe.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  return address.port;
}

it('keeps a stopped health server stopped', async () => {
  const port = await reservePort();
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    state: () => ({
      hasLock: false,
      lastBeatAt: null,
      channelStatus: 'disconnected',
    }),
  });

  await health.start();
  await health.stop();
  await health.stop();
  await health.start();

  await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
});

it('returns 404 for dev inbound outside local fake mode', async () => {
  const port = await reservePort();
  const onDevInbound = vi.fn().mockReturnValue(true);
  const onDevHistory = vi.fn().mockReturnValue(true);
  const onDevInboundEdit = vi.fn().mockReturnValue(true);
  const onDevProviderEdits = vi.fn().mockReturnValue([]);
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    appEnv: 'staging',
    providerType: 'fake',
    onDevInbound,
    onDevHistory,
    onDevInboundEdit,
    onDevProviderEdits,
    state: () => ({
      hasLock: true,
      lastBeatAt: new Date(),
      channelStatus: 'disconnected',
    }),
  });

  await health.start();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dev/inbound`, {
      method: 'POST',
      body: '{}',
    });
    expect(response.status).toBe(404);
    expect(onDevInbound).not.toHaveBeenCalled();
    const historyResponse = await fetch(
      `http://127.0.0.1:${port}/dev/history`,
      {
        method: 'POST',
        body: JSON.stringify({ messages: [], contacts: [], chats: [] }),
      },
    );
    expect(historyResponse.status).toBe(404);
    expect(onDevHistory).not.toHaveBeenCalled();
    const editResponse = await fetch(
      `http://127.0.0.1:${port}/dev/inbound-edit`,
      { method: 'POST', body: '{}' },
    );
    expect(editResponse.status).toBe(404);
    expect(onDevInboundEdit).not.toHaveBeenCalled();
    const providerEditsResponse = await fetch(
      `http://127.0.0.1:${port}/dev/provider-edits`,
    );
    expect(providerEditsResponse.status).toBe(404);
    expect(onDevProviderEdits).not.toHaveBeenCalled();
  } finally {
    await health.stop();
  }
});

it('forwards local fake inbound message edits', async () => {
  const port = await reservePort();
  const onDevInboundEdit = vi.fn().mockReturnValue(true);
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    appEnv: 'local',
    providerType: 'fake',
    onDevInboundEdit,
    state: () => ({
      hasLock: true,
      lastBeatAt: new Date(),
      channelStatus: 'disconnected',
    }),
  });

  await health.start();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dev/inbound-edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerMessageId: 'target-message',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: null,
        fromMe: false,
        body: 'Texto editado',
        caption: null,
      }),
    });

    expect(response.status).toBe(202);
    expect(onDevInboundEdit).toHaveBeenCalledWith({
      providerMessageId: 'target-message',
      chatJid: '5511991234567@s.whatsapp.net',
      phoneE164: null,
      fromMe: false,
      body: 'Texto editado',
      caption: null,
    });
  } finally {
    await health.stop();
  }
});

it('returns provider edits only in local fake mode', async () => {
  const port = await reservePort();
  const edits = [
    {
      to: '5511991234567@s.whatsapp.net',
      providerMessageId: 'provider-message-1',
      body: 'Texto atualizado',
    },
  ];
  const onDevProviderEdits = vi.fn().mockReturnValue(edits);
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    appEnv: 'local',
    providerType: 'fake',
    onDevProviderEdits,
    state: () => ({
      hasLock: true,
      lastBeatAt: new Date(),
      channelStatus: 'connected',
    }),
  });

  await health.start();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dev/provider-edits`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ edits });
    expect(onDevProviderEdits).toHaveBeenCalledOnce();
  } finally {
    await health.stop();
  }
});

it('forwards local fake history batches and parses message timestamps', async () => {
  const port = await reservePort();
  const onDevHistory = vi.fn().mockReturnValue(true);
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    appEnv: 'local',
    providerType: 'fake',
    onDevHistory,
    state: () => ({
      hasLock: true,
      lastBeatAt: new Date(),
      channelStatus: 'disconnected',
    }),
  });
  const timestamp = '2026-12-12T12:00:00.000Z';
  const batch: HistoryBatch = {
    messages: [
      {
        providerMessageId: 'history-1',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: '+5511991234567',
        fromMe: false,
        timestamp: new Date(timestamp),
        pushName: 'Lead',
        type: 'text',
        body: 'Histórico',
        caption: null,
        quotedProviderMessageId: null,
        reactionTargetId: null,
        adReferral: null,
      },
    ],
    contacts: [{ jid: '5511991234567@s.whatsapp.net', name: 'Lead' }],
    chats: [{ jid: '5511991234567@s.whatsapp.net', unreadCount: 1 }],
  };

  await health.start();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dev/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
    });

    expect(response.status).toBe(202);
    expect(onDevHistory).toHaveBeenCalledWith(batch);
  } finally {
    await health.stop();
  }
});

it('forwards local fake inbound messages and base64 media', async () => {
  const port = await reservePort();
  const onDevInbound = vi.fn().mockReturnValue(true);
  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port,
    heartbeatIntervalMs: 30_000,
    appEnv: 'local',
    providerType: 'fake',
    onDevInbound,
    state: () => ({
      hasLock: true,
      lastBeatAt: new Date(),
      channelStatus: 'disconnected',
    }),
  });
  const timestamp = '2026-12-12T12:00:00.000Z';
  const media = Buffer.from('fake media');

  await health.start();
  try {
    const response = await fetch(`http://127.0.0.1:${port}/dev/inbound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerMessageId: 'dev-1',
        chatJid: '5511991234567@s.whatsapp.net',
        phoneE164: '+5511991234567',
        fromMe: false,
        timestamp,
        pushName: 'Lead',
        type: 'image',
        body: null,
        caption: null,
        media: {
          ref: { provider: 'fake', id: 'media-1' },
          mime: 'image/png',
          size: media.length,
          durationS: null,
          fileName: 'photo.png',
        },
        location: null,
        quotedProviderMessageId: null,
        reactionTargetId: null,
        adReferral: null,
        mediaBase64: media.toString('base64'),
      }),
    });

    expect(response.status).toBe(202);
    const [message, receivedMedia] = onDevInbound.mock.calls[0] as [
      Record<string, unknown>,
      Buffer,
    ];
    expect(message.timestamp).toEqual(new Date(timestamp));
    expect(message).not.toHaveProperty('mediaBase64');
    expect(receivedMedia).toEqual(media);
  } finally {
    await health.stop();
  }
});
