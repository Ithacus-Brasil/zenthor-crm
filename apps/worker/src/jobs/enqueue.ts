import type { Pool, PoolClient } from 'pg';

export type EnqueueJobInput = {
  type: string;
  payload: unknown;
  runAt?: Date | string;
  idempotencyKey?: string | null;
};

export async function enqueueJob(
  pool: Pool | PoolClient,
  { type, payload, runAt, idempotencyKey }: EnqueueJobInput,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `select public.enqueue_job(
      $1::text,
      $2::jsonb,
      coalesce($3::timestamptz, pg_catalog.now()),
      $4::text
    ) as id`,
    [
      type,
      JSON.stringify(payload ?? {}),
      runAt ?? null,
      idempotencyKey ?? null,
    ],
  );
  const id = rows[0]?.id;

  if (!id) {
    throw new Error('enqueue_job returned no id');
  }

  return id;
}
