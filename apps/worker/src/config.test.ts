import { describe, expect, it } from 'vitest';
import { hostname } from 'node:os';
import { parseConfig } from './config.js';

const databaseUrl = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

describe('parseConfig', () => {
  it('parses required config and applies defaults', () => {
    expect(parseConfig({ DATABASE_URL: databaseUrl })).toEqual({
      DATABASE_URL: databaseUrl,
      WORKER_ID: hostname(),
      APP_ENV: 'local',
      LOG_LEVEL: 'info',
      HEALTH_PORT: 8081,
      POLL_INTERVAL_MS: 5000,
      HEARTBEAT_INTERVAL_MS: 30_000,
      AUTOMATION_TICK_MS: 30_000,
      AI_DEBOUNCE_MS: 8000,
      CHANNEL_PROVIDER: 'fake',
      WA_SYNC_FULL_HISTORY: false,
      FAKE_CONNECT_DELAY_MS: 5000,
    });
  });

  it('accepts explicit worker settings', () => {
    expect(
      parseConfig({
        DATABASE_URL: databaseUrl,
        WORKER_ID: 'worker-test',
        APP_ENV: 'staging',
        LOG_LEVEL: 'debug',
        HEALTH_PORT: '9081',
        POLL_INTERVAL_MS: '2500',
        HEARTBEAT_INTERVAL_MS: '15000',
        AUTOMATION_TICK_MS: '12000',
        OPENAI_API_KEY: 'test-key',
        AI_CHAT_MODEL: 'test-chat-model',
        AI_TRANSCRIBE_MODEL: 'test-transcribe-model',
        AI_DEBOUNCE_MS: '1200',
        CHANNEL_PROVIDER: 'baileys',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        SUPABASE_SERVICE_ROLE_KEY: 'local-test-service-role',
        WA_VERSION: '2.3000.1058448691',
        WA_SYNC_FULL_HISTORY: 'true',
        CHANNEL_ID: 'f7200000-0000-4000-8000-000000000001',
        FAKE_CONNECT_DELAY_MS: '750',
      }),
    ).toMatchObject({
      WORKER_ID: 'worker-test',
      APP_ENV: 'staging',
      LOG_LEVEL: 'debug',
      HEALTH_PORT: 9081,
      POLL_INTERVAL_MS: 2500,
      HEARTBEAT_INTERVAL_MS: 15_000,
      AUTOMATION_TICK_MS: 12_000,
      OPENAI_API_KEY: 'test-key',
      AI_CHAT_MODEL: 'test-chat-model',
      AI_TRANSCRIBE_MODEL: 'test-transcribe-model',
      AI_DEBOUNCE_MS: 1200,
      CHANNEL_PROVIDER: 'baileys',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'local-test-service-role',
      WA_VERSION: '2.3000.1058448691',
      WA_SYNC_FULL_HISTORY: true,
      CHANNEL_ID: 'f7200000-0000-4000-8000-000000000001',
      FAKE_CONNECT_DELAY_MS: 750,
    });
  });

  it('treats blank optional AI settings as unset', () => {
    const config = parseConfig({
      DATABASE_URL: databaseUrl,
      OPENAI_API_KEY: '  ',
      AI_CHAT_MODEL: '',
      AI_TRANSCRIBE_MODEL: '\t',
    });

    expect(config.OPENAI_API_KEY).toBeUndefined();
    expect(config.AI_CHAT_MODEL).toBeUndefined();
    expect(config.AI_TRANSCRIBE_MODEL).toBeUndefined();
  });

  it('rejects missing or invalid configuration', () => {
    expect(() => parseConfig({})).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        APP_ENV: 'preview',
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        HEALTH_PORT: '70000',
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        WA_VERSION: '2.3000.latest',
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        WA_SYNC_FULL_HISTORY: 'yes',
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        AI_DEBOUNCE_MS: '-1',
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        DATABASE_URL: databaseUrl,
        CHANNEL_PROVIDER: 'baileys',
      }),
    ).toThrow();
  });
});
