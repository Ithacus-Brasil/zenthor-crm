import { EventEmitter } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { FakeChannelProvider } from '../channel/fake-provider.js';
import { OutboundSender } from './sender.js';

describe('OutboundSender listener teardown', () => {
  it('keeps an error listener attached through unlisten and release', async () => {
    let client!: EventEmitter & {
      query: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
    };
    client = Object.assign(new EventEmitter(), {
      query: vi.fn(async (query: string) => {
        if (query === 'UNLISTEN outbound') {
          client.emit('error', new Error('during unlisten'));
        }
        return { rows: [] };
      }),
      release: vi.fn(() => {
        client.emit('error', new Error('during release'));
      }),
    });
    const pool = {
      connect: vi.fn().mockResolvedValue(client as unknown as PoolClient),
      query: vi.fn().mockResolvedValue({ rows: [] }),
    } as unknown as Pool;
    const sender = new OutboundSender({
      pool,
      channelId: 'f7200000-0000-4000-8000-000000000001',
      provider: new FakeChannelProvider(),
      logger: pino({ enabled: false }),
      isConnected: () => true,
      onFatal: async () => undefined,
      pollIntervalMs: 60_000,
      staleSweepIntervalMs: 60_000,
    });

    await sender.start();
    await expect(sender.stop()).resolves.toBeUndefined();

    expect(client.query).toHaveBeenCalledWith('UNLISTEN outbound');
    expect(client.release).toHaveBeenCalledOnce();
    expect(client.listenerCount('error')).toBe(0);
  });
});
