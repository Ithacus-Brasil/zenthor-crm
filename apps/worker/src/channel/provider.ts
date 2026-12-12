import type { WorkerConfig } from '../config.js';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import { BaileysProvider } from './baileys/provider.js';
import { FakeChannelProvider } from './fake-provider.js';
import type { ChannelProvider } from './types.js';

export function createChannelProvider(
  provider: WorkerConfig['CHANNEL_PROVIDER'],
  pool: Pool,
  channelId: string,
  logger: Logger,
  fakeConnectDelayMs: number,
  fakeRegistered = false,
  waVersion?: string,
  waSyncFullHistory = false,
): ChannelProvider {
  if (provider === 'baileys') {
    return new BaileysProvider({
      pool,
      channelId,
      logger,
      waVersion,
      syncFullHistory: waSyncFullHistory,
    });
  }

  return new FakeChannelProvider(fakeConnectDelayMs, fakeRegistered);
}
