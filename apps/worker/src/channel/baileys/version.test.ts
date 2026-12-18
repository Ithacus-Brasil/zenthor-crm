import { describe, expect, it, vi } from 'vitest';
import { parseBaileysVersion, resolveBaileysVersion } from './version.js';

const bundled: [number, number, number] = [2, 3000, 1043857760];
const latest: [number, number, number] = [2, 3000, 1058448691];

describe('parseBaileysVersion', () => {
  it('parses a three-part WhatsApp Web version', () => {
    expect(parseBaileysVersion('2.3000.1058448691')).toEqual(latest);
  });

  it('rejects malformed or unsafe version components', () => {
    expect(parseBaileysVersion('2.3000.latest')).toBeNull();
    expect(parseBaileysVersion('2.3000')).toBeNull();
    expect(parseBaileysVersion('2.3000.9007199254740992')).toBeNull();
  });
});

describe('resolveBaileysVersion', () => {
  it('uses the configured override without fetching', async () => {
    const fetchLatest = vi.fn(async () => latest);

    await expect(
      resolveBaileysVersion({
        override: '2.3000.1058448691',
        fetchLatest,
        bundled,
      }),
    ).resolves.toEqual({ version: latest, source: 'override' });
    expect(fetchLatest).not.toHaveBeenCalled();
  });

  it('uses the fetched version when no override is configured', async () => {
    const fetchLatest = vi.fn(async () => latest);

    await expect(
      resolveBaileysVersion({ fetchLatest, bundled }),
    ).resolves.toEqual({ version: latest, source: 'latest' });
    expect(fetchLatest).toHaveBeenCalledWith(5000);
  });

  it('falls back to the bundled version when fetching fails or times out', async () => {
    await expect(
      resolveBaileysVersion({
        fetchLatest: async () => {
          throw new Error('offline');
        },
        bundled,
      }),
    ).resolves.toEqual({ version: bundled, source: 'bundled' });

    await expect(
      resolveBaileysVersion({
        fetchLatest: () => new Promise(() => {}),
        bundled,
        timeoutMs: 1,
      }),
    ).resolves.toEqual({ version: bundled, source: 'bundled' });
  });
});
