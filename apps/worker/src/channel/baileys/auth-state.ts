import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import type { Pool } from 'pg';

type AuthStateRow = {
  key: string;
  value: unknown;
};

function serialize(value: unknown): string {
  const result = JSON.stringify(value, BufferJSON.replacer);
  if (result === undefined) {
    throw new Error('Unable to serialize WhatsApp auth state.');
  }

  return result;
}

function deserialize<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value), BufferJSON.reviver) as T;
}

export async function usePostgresAuthState(pool: Pool, channelId: string) {
  const { rows } = await pool.query<AuthStateRow>(
    `select key, value
     from public.channel_auth_state
     where channel_id = $1
       and key = 'creds'`,
    [channelId],
  );
  const creds = rows[0]
    ? deserialize<AuthenticationState['creds']>(rows[0].value)
    : initAuthCreds();
  let writeQueue = Promise.resolve();
  let cleared = false;
  const enqueueWrite = (write: () => Promise<void>) => {
    const result = writeQueue.then(write);
    writeQueue = result.catch(() => undefined);
    return result;
  };

  const saveCreds = () => {
    if (cleared) return Promise.resolve();
    const value = serialize(creds);
    return enqueueWrite(async () => {
      if (cleared) return;
      await pool.query(
        `insert into public.channel_auth_state (channel_id, key, value)
         values ($1, 'creds', $2::jsonb)
         on conflict (channel_id, key) do update set
           value = excluded.value,
           updated_at = pg_catalog.now()`,
        [channelId, value],
      );
    });
  };

  const keys: AuthenticationState['keys'] = {
    async get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
      if (ids.length === 0) return {};

      const prefix = `${type}-`;
      const { rows: keyRows } = await pool.query<AuthStateRow>(
        `select key, value
         from public.channel_auth_state
         where channel_id = $1
           and key = any($2::text[])`,
        [channelId, ids.map((id) => `${prefix}${id}`)],
      );
      const result: Record<string, SignalDataTypeMap[T]> = {};

      for (const row of keyRows) {
        const id = row.key.slice(prefix.length);
        const value = deserialize<SignalDataTypeMap[T]>(row.value);
        result[id] =
          type === 'app-state-sync-key'
            ? (proto.Message.AppStateSyncKeyData.fromObject(
                value as proto.Message.IAppStateSyncKeyData,
              ) as unknown as SignalDataTypeMap[T])
            : value;
      }

      return result;
    },
    async set(data: SignalDataSet) {
      if (cleared) return;

      const upserts: { key: string; value: string }[] = [];
      const deletes: string[] = [];

      for (const [type, entries] of Object.entries(data)) {
        if (!entries) continue;
        for (const [id, value] of Object.entries(entries)) {
          const key = `${type}-${id}`;
          if (value === null) {
            deletes.push(key);
          } else {
            upserts.push({ key, value: serialize(value) });
          }
        }
      }

      await enqueueWrite(async () => {
        if (cleared) return;

        const client = await pool.connect();
        try {
          await client.query('begin');
          if (upserts.length > 0) {
            await client.query(
              `insert into public.channel_auth_state (channel_id, key, value)
               select $1, entries.key, entries.value
               from unnest($2::text[], $3::jsonb[]) as entries(key, value)
               on conflict (channel_id, key) do update set
                 value = excluded.value,
                 updated_at = pg_catalog.now()`,
              [
                channelId,
                upserts.map(({ key }) => key),
                upserts.map(({ value }) => value),
              ],
            );
          }
          if (deletes.length > 0) {
            await client.query(
              `delete from public.channel_auth_state
               where channel_id = $1
                 and key = any($2::text[])`,
              [channelId, deletes],
            );
          }
          await client.query('commit');
        } catch (error) {
          await client.query('rollback');
          throw error;
        } finally {
          client.release();
        }
      });
    },
  };
  const state: AuthenticationState = { creds, keys };

  return {
    state,
    saveCreds,
    clear: async () => {
      cleared = true;
      await enqueueWrite(async () => {
        await pool.query(
          'delete from public.channel_auth_state where channel_id = $1',
          [channelId],
        );
      });
    },
    isRegistered: async () =>
      Boolean(state.creds.me?.id) || state.creds.registered,
  };
}
