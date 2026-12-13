import { hostname } from 'node:os';
import { z } from 'zod';
import { parseBaileysVersion } from './channel/baileys/version.js';

const optionalNonBlankString = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().min(1).optional(),
);

const configSchema = z
  .object({
    DATABASE_URL: z.string().url(),
    WORKER_ID: z.string().trim().min(1).optional(),
    APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    HEALTH_PORT: z.coerce.number().int().min(1).max(65_535).default(8081),
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
    HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
    AUTOMATION_TICK_MS: z.coerce.number().int().positive().default(30_000),
    OPENAI_API_KEY: optionalNonBlankString,
    AI_CHAT_MODEL: optionalNonBlankString,
    AI_TRANSCRIBE_MODEL: optionalNonBlankString,
    AI_DEBOUNCE_MS: z.coerce.number().int().nonnegative().default(8000),
    CHANNEL_PROVIDER: z.enum(['fake', 'baileys']).default('fake'),
    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1).optional(),
    WA_VERSION: z
      .string()
      .refine((value) => parseBaileysVersion(value) !== null, {
        message: 'WA_VERSION must use the format major.minor.patch.',
      })
      .optional(),
    WA_SYNC_FULL_HISTORY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    CHANNEL_ID: z.string().uuid().optional(),
    FAKE_CONNECT_DELAY_MS: z.coerce.number().int().nonnegative().default(5000),
  })
  .superRefine((config, context) => {
    if (config.CHANNEL_PROVIDER !== 'baileys') return;

    if (!config.SUPABASE_URL) {
      context.addIssue({
        code: 'custom',
        message: 'SUPABASE_URL is required for the Baileys provider.',
        path: ['SUPABASE_URL'],
      });
    }
    if (!config.SUPABASE_SERVICE_ROLE_KEY) {
      context.addIssue({
        code: 'custom',
        message:
          'SUPABASE_SERVICE_ROLE_KEY is required for the Baileys provider.',
        path: ['SUPABASE_SERVICE_ROLE_KEY'],
      });
    }
  });

export function parseConfig(env: NodeJS.ProcessEnv = process.env) {
  const config = configSchema.parse(env);

  return {
    ...config,
    WORKER_ID: config.WORKER_ID ?? hostname(),
  };
}

export type WorkerConfig = ReturnType<typeof parseConfig>;
