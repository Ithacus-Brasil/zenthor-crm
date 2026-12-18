import { BufferJSON } from '@whiskeysockets/baileys';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { usePostgresAuthState } from './auth-state.js';

describe('usePostgresAuthState', () => {
  it('persists concurrent credential snapshots in call order', async () => {
    const database = new Map<string, unknown>();
    let credentialWrites = 0;
    const query = vi.fn(async (text: string, values?: unknown[]) => {
      if (text.includes("and key = 'creds'")) {
        const value = database.get('creds');
        return {
          rows: value === undefined ? [] : [{ key: 'creds', value }],
        };
      }
      if (text.includes("values ($1, 'creds', $2::jsonb)")) {
        const writeNumber = ++credentialWrites;
        const value = JSON.parse(String(values?.[1])) as unknown;
        if (writeNumber === 1) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        database.set('creds', value);
        return { rows: [] };
      }

      throw new Error(`Unexpected query: ${text}`);
    });
    const pool = { query } as unknown as Pool;
    const auth = await usePostgresAuthState(
      pool,
      'f7200000-0000-4000-8000-000000000001',
    );

    auth.state.creds.registered = false;
    const firstSave = auth.saveCreds();
    auth.state.creds.registered = true;
    const secondSave = auth.saveCreds();
    const secondSnapshot = JSON.parse(
      JSON.stringify(auth.state.creds, BufferJSON.replacer),
    ) as unknown;

    await Promise.all([firstSave, secondSave]);

    expect(database.get('creds')).toEqual(secondSnapshot);
  });

  it('does not restore credentials after a queued save is cleared', async () => {
    const database = new Map<string, unknown>();
    let resolveWriteStarted: () => void = () => undefined;
    let releaseWrite: () => void = () => undefined;
    const writeStarted = new Promise<void>((resolve) => {
      resolveWriteStarted = resolve;
    });
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    const query = vi.fn(async (text: string, values?: unknown[]) => {
      if (text.includes("and key = 'creds'")) {
        const value = database.get('creds');
        return {
          rows: value === undefined ? [] : [{ key: 'creds', value }],
        };
      }
      if (text.includes("values ($1, 'creds', $2::jsonb)")) {
        resolveWriteStarted();
        await writeGate;
        database.set('creds', JSON.parse(String(values?.[1])) as unknown);
        return { rows: [] };
      }
      if (text.includes('delete from public.channel_auth_state')) {
        database.delete('creds');
        return { rows: [] };
      }

      throw new Error(`Unexpected query: ${text}`);
    });
    const pool = { query } as unknown as Pool;
    const auth = await usePostgresAuthState(
      pool,
      'f7200000-0000-4000-8000-000000000001',
    );

    const pendingSave = auth.saveCreds();
    await writeStarted;
    const clearing = auth.clear();
    releaseWrite();
    await Promise.all([pendingSave, clearing]);

    await auth.saveCreds();
    await auth.state.keys.set({});

    expect(database.has('creds')).toBe(false);
    expect(query).toHaveBeenCalledTimes(3);
  });
});
