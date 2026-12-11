import type { WorkerConfig } from '../config.js';
import { FakeChannelProvider } from './fake-provider.js';
import type { ChannelProvider } from './types.js';

export function createChannelProvider(
  provider: WorkerConfig['CHANNEL_PROVIDER'],
): ChannelProvider {
  if (provider === 'baileys') {
    throw new Error('not implemented yet');
  }

  return new FakeChannelProvider();
}
