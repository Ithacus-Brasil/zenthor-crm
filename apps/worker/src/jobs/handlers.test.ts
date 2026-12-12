import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { handlers } from './handlers.js';

describe('job handlers', () => {
  it('does not log the system ping payload', async () => {
    const logger = { info: vi.fn() };

    await handlers['system.ping']!(
      {
        id: 'job-1',
        type: 'system.ping',
        payload: {
          body: 'Private message body',
          phoneE164: '+5511991234567',
        },
        attempts: 0,
        max_attempts: 1,
      },
      {
        logger: logger as unknown as Logger,
        pool: {} as Pool,
        provider: null,
        config: null,
      },
    );

    expect(logger.info).toHaveBeenCalledWith(
      { jobId: 'job-1' },
      'system.ping handled',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(
      'Private message body',
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(
      '+5511991234567',
    );
  });
});
