import { hostname } from 'node:os';
import { z } from 'zod';
import { parseBaileysVersion } from './channel/baileys/version.js';

const configSchema = z.object({
  DATABASE_URL: z.string().url(),
  WORKER_ID: z.string().trim().min(1).optional(),
  APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(8081),
  POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  CHANNEL_PROVIDER: z.enum(['fake', 'baileys']).default('fake'),
  WA_VERSION: z
    .string()
    .refine((value) => parseBaileysVersion(value) !== null, {
      message: 'WA_VERSION must use the format major.minor.patch.',
    })
    .optional(),
  CHANNEL_ID: z.string().uuid().optional(),
  FAKE_CONNECT_DELAY_MS: z.coerce.number().int().nonnegative().default(5000),
});

export function parseConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = configSchema.parse(env);

  return {
    ...config,
    WORKER_ID: config.WORKER_ID ?? hostname(),
  };
}

export type WorkerConfig = ReturnType<typeof parseConfig>;
