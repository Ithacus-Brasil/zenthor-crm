import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { expect, it, vi } from 'vitest';
import { WorkerHealthServer } from './health.js';

it('keeps a stopped health server stopped', async () => {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address() as AddressInfo;
  await new Promise<void>((resolve, reject) => {
    probe.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  const health = new WorkerHealthServer({
    pool: { query: vi.fn() } as unknown as Pool,
    workerId: 'health-test',
    port: address.port,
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

  await expect(
    fetch(`http://127.0.0.1:${address.port}/health`),
  ).rejects.toThrow();
});
