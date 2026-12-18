import { describe, expect, it } from 'vitest';

import { readEnvironment } from '../../../scripts/copy-catalog.mjs';

const baseEnvironment = {
  SOURCE_DATABASE_URL: 'postgres://source',
  TARGET_DATABASE_URL: 'postgres://target',
  SOURCE_SUPABASE_URL: 'https://source.example',
  SOURCE_SERVICE_ROLE_KEY: 'source-key',
  TARGET_SUPABASE_URL: 'https://target.example',
  TARGET_SERVICE_ROLE_KEY: 'target-key',
};

describe('catalog copy environment', () => {
  it.each(['SOURCE_SUPABASE_URL', 'TARGET_SUPABASE_URL'])(
    'rejects remote HTTP for %s',
    (name) => {
      expect(() =>
        readEnvironment({
          ...baseEnvironment,
          [name]: 'http://staging.example',
        }),
      ).toThrow(`${name} must use HTTPS`);
    },
  );

  it('allows HTTPS and HTTP loopback endpoints', () => {
    expect(
      readEnvironment({
        ...baseEnvironment,
        SOURCE_SUPABASE_URL: 'http://localhost:54321',
        TARGET_SUPABASE_URL: 'http://[::1]:55321',
      }),
    ).toMatchObject({
      SOURCE_SUPABASE_URL: 'http://localhost:54321',
      TARGET_SUPABASE_URL: 'http://[::1]:55321',
    });
  });

  it('rejects non-HTTP protocols', () => {
    expect(() =>
      readEnvironment({
        ...baseEnvironment,
        SOURCE_SUPABASE_URL: 'ftp://localhost',
      }),
    ).toThrow('SOURCE_SUPABASE_URL must use HTTPS');
  });
});
