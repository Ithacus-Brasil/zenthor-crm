import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import pino from 'pino';
import { enqueueJob } from '../../src/jobs/enqueue.js';
import { handlers } from '../../src/jobs/handlers.js';
import { JobRunner, type JobHandler } from '../../src/jobs/runner.js';

type JobRow = {
  id: string;
  type: string;
  status: string;
  attempts: number;
  run_at: Date | string;
  last_error: string | null;
  locked_at: Date | string | null;
  locked_by: string | null;
};

const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
});
const testPrefix = `worker-it-${randomUUID()}`;
const testRunners: JobRunner[] = [];
const logger = pino({ level: 'silent' });

function createRunner(
  registeredHandlers: Record<string, JobHandler>,
  batchSize = 10,
  pollIntervalMs = 60_000,
  workerId = `integration-${randomUUID()}`,
) {
  const runner = new JobRunner({
    pool,
    workerId,
    handlers: registeredHandlers,
    batchSize,
    pollIntervalMs,
    logger,
    onFatal: async () => undefined,
  });
  testRunners.push(runner);

  return runner;
}

async function readJob(id: string) {
  const { rows } = await pool.query<JobRow>(
    `select
       id,
       type,
       status::text as status,
       attempts,
       run_at,
       last_error,
       locked_at,
       locked_by
     from public.jobs
     where id = $1`,
    [id],
  );

  return rows[0] ?? null;
}

async function waitForJob(
  id: string,
  predicate: (job: JobRow) => boolean,
  timeoutMs = 5_000,
): Promise<JobRow> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const job = await readJob(id);
    if (job && predicate(job)) return job;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error(`Job ${id} did not reach the expected state`);
}

async function enqueueTestJob(
  name: string,
  type: string,
  payload: unknown = {},
) {
  return enqueueJob(pool, {
    type,
    payload,
    idempotencyKey: `${testPrefix}-${name}`,
  });
}

afterEach(async () => {
  const runners = testRunners.splice(0);
  await Promise.all(runners.map((runner) => runner.stop()));
});

afterAll(async () => {
  try {
    await pool.query('delete from public.jobs where idempotency_key like $1', [
      `${testPrefix}%`,
    ]);
  } finally {
    await pool.end();
  }
});

beforeAll(async () => {
  await pool.query('select 1');
});

describe('worker job integration', () => {
  it('does not return overlapping concurrent claims', async () => {
    const jobIds = await Promise.all(
      Array.from({ length: 24 }, (_, index) =>
        enqueueTestJob(`concurrent-${index}`, 'worker.integration.concurrent', {
          index,
        }),
      ),
    );

    const [first, second] = await Promise.all([
      pool.query<JobRow>(
        'select * from public.claim_jobs($1, $2::text[], $3)',
        ['claimant-one', ['worker.integration.concurrent'], 12],
      ),
      pool.query<JobRow>(
        'select * from public.claim_jobs($1, $2::text[], $3)',
        ['claimant-two', ['worker.integration.concurrent'], 12],
      ),
    ]);
    const claimedIds = [...first.rows, ...second.rows].map(({ id }) => id);

    expect(claimedIds).toHaveLength(24);
    expect(new Set(claimedIds).size).toBe(24);
    expect(claimedIds.sort()).toEqual(jobIds.sort());
  });

  it('leaves unregistered types pending', async () => {
    const id = await enqueueTestJob(
      'unregistered',
      'worker.integration.unregistered',
    );

    const { rows } = await pool.query<JobRow>(
      'select * from public.claim_jobs($1, $2::text[], $3)',
      ['registered-only', ['system.ping'], 10],
    );
    const job = await readJob(id);

    expect(rows.some((row) => row.id === id)).toBe(false);
    expect(job?.status).toBe('pending');
    expect(job?.attempts).toBe(0);
  });

  it('requeues a job owned by itself before claiming it', async () => {
    const id = await enqueueTestJob(
      'self-requeue',
      'worker.integration.self-requeue',
    );
    const workerId = `integration-${randomUUID()}`;
    await pool.query(
      `update public.jobs
       set
         status = 'running',
         attempts = 1,
         locked_at = pg_catalog.now(),
         locked_by = $2
       where id = $1`,
      [id, workerId],
    );
    const observedAttempts: number[] = [];
    const runner = createRunner(
      {
        'worker.integration.self-requeue': async (job) => {
          observedAttempts.push(job.attempts);
        },
      },
      1,
      60_000,
      workerId,
    );

    await runner.start();
    const completed = await waitForJob(id, (job) => job.status === 'done');

    expect(observedAttempts).toEqual([2]);
    expect(completed.attempts).toBe(2);
  });

  it('requeues a thrown handler with a future run time and an incremented attempt', async () => {
    const id = await enqueueTestJob('retry', 'worker.integration.retry');
    const runner = createRunner(
      {
        'worker.integration.retry': async () => {
          throw new Error('retry integration failure');
        },
      },
      1,
    );

    await runner.start();
    const retried = await waitForJob(
      id,
      (job) => job.status === 'pending' && job.attempts === 1,
    );

    expect(new Date(retried.run_at).getTime()).toBeGreaterThan(Date.now());
    expect(retried.last_error).toBe('retry integration failure');
  });

  it('releases unstarted claimed jobs on shutdown without consuming attempts', async () => {
    const jobIds = await Promise.all(
      Array.from({ length: 3 }, (_, index) =>
        enqueueTestJob(`shutdown-${index}`, 'worker.integration.shutdown'),
      ),
    );
    const startedJobIds: string[] = [];
    let notifyFirstStarted!: () => void;
    let releaseFirst!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      notifyFirstStarted = resolve;
    });
    const firstHandlerGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const runner = createRunner(
      {
        'worker.integration.shutdown': async (job) => {
          startedJobIds.push(job.id);
          if (startedJobIds.length === 1) {
            notifyFirstStarted();
            await firstHandlerGate;
          }
        },
      },
      3,
    );

    await runner.start();
    try {
      await firstStarted;
      const stopPromise = runner.stop();
      releaseFirst();
      await stopPromise;
    } finally {
      releaseFirst();
      await runner.stop();
    }

    expect(startedJobIds).toHaveLength(1);
    const completed = await readJob(startedJobIds[0]!);
    expect(completed?.status).toBe('done');
    expect(completed?.attempts).toBe(1);

    const unstartedIds = jobIds.filter((id) => id !== startedJobIds[0]);
    const unstartedJobs = await Promise.all(unstartedIds.map(readJob));
    expect(
      unstartedJobs.map((job) => ({
        status: job?.status,
        attempts: job?.attempts,
        lockedAt: job?.locked_at,
        lockedBy: job?.locked_by,
      })),
    ).toEqual([
      {
        status: 'pending',
        attempts: 0,
        lockedAt: null,
        lockedBy: null,
      },
      {
        status: 'pending',
        attempts: 0,
        lockedAt: null,
        lockedBy: null,
      },
    ]);
  });

  it('marks a job failed when its handler reaches max attempts', async () => {
    const id = await enqueueTestJob(
      'max-attempts',
      'worker.integration.max-attempts',
    );
    await pool.query(
      'update public.jobs set attempts = 2, max_attempts = 3 where id = $1',
      [id],
    );
    const runner = createRunner(
      {
        'worker.integration.max-attempts': async () => {
          throw new Error('max attempts integration failure');
        },
      },
      1,
    );

    await runner.start();
    const failed = await waitForJob(id, (job) => job.status === 'failed');

    expect(failed.attempts).toBe(3);
    expect(failed.last_error).toBe('max attempts integration failure');
    expect(failed.locked_at).toBeNull();
    expect(failed.locked_by).toBeNull();
  });

  it('returns the same job id for an idempotent enqueue', async () => {
    const idempotencyKey = `${testPrefix}-idempotent`;
    const [first, second] = await Promise.all([
      enqueueJob(pool, {
        type: 'worker.integration.idempotent',
        payload: { version: 1 },
        idempotencyKey,
      }),
      enqueueJob(pool, {
        type: 'worker.integration.idempotent',
        payload: { version: 2 },
        idempotencyKey,
      }),
    ]);

    expect(first).toBe(second);
  });

  it('requeues jobs left running before the stale cutoff', async () => {
    const idempotencyKey = `${testPrefix}-stale`;
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.jobs (
         type,
         payload,
         status,
         attempts,
         max_attempts,
         locked_at,
         locked_by,
         idempotency_key
       )
       values (
         'worker.integration.stale',
         '{}'::jsonb,
         'running',
         1,
         5,
         pg_catalog.now() - interval '2 hours',
         'dead-worker',
         $1
       )
       returning id`,
      [idempotencyKey],
    );

    const { rows: requeued } = await pool.query<{ requeue_stale_jobs: number }>(
      'select public.requeue_stale_jobs(pg_catalog.now())',
    );
    const job = await readJob(rows[0]!.id);

    expect(Number(requeued[0]?.requeue_stale_jobs)).toBeGreaterThan(0);
    expect(job?.status).toBe('pending');
    expect(job?.locked_at).toBeNull();
    expect(job?.locked_by).toBeNull();
  });

  it('allows only one advisory-lock client', async () => {
    const firstClient = await pool.connect();
    const secondClient = await pool.connect();

    try {
      const first = await firstClient.query<{ acquired: boolean }>(
        'select pg_try_advisory_lock(hashtext($1)) as acquired',
        ['zenthor-worker'],
      );
      const second = await secondClient.query<{ acquired: boolean }>(
        'select pg_try_advisory_lock(hashtext($1)) as acquired',
        ['zenthor-worker'],
      );

      expect(first.rows[0]?.acquired).toBe(true);
      expect(second.rows[0]?.acquired).toBe(false);
    } finally {
      await firstClient.query('select pg_advisory_unlock(hashtext($1))', [
        'zenthor-worker',
      ]);
      firstClient.release();
      secondClient.release();
    }
  });

  it('processes system.ping through NOTIFY within two seconds', async () => {
    const runner = createRunner(handlers, 1, 10_000);
    await runner.start();

    const startedAt = Date.now();
    const id = await enqueueTestJob('notify-ping', 'system.ping', {
      source: 'integration',
    });
    const completed = await waitForJob(
      id,
      (job) => job.status === 'done',
      2_000,
    );

    expect(completed.status).toBe('done');
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  it('processes inventory.back_in_stock through the registered handler', async () => {
    const sellerId = randomUUID();
    const productId = randomUUID();
    const variantId = randomUUID();
    const contactId = randomUUID();
    const phone = `+1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
    const model = `IT${randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const runner = createRunner(handlers, 1);

    try {
      await pool.query(
        `insert into auth.users (
           id,
           email,
           raw_app_meta_data,
           raw_user_meta_data
         )
         values ($1, $2, '{"role":"seller"}', '{"full_name":"Restock Integration Seller"}')`,
        [sellerId, `restock-${sellerId}@example.test`],
      );
      await pool.query(
        `insert into public.products (id, brand, model, position)
         values ($1, 'Integration', $2, 991)`,
        [productId, model],
      );
      await pool.query(
        `insert into public.product_variants (id, product_id, color, quantity)
         values ($1, $2, 'Azul', 2)`,
        [variantId, productId],
      );
      await pool.query(
        `insert into public.contacts (
           id,
           name,
           phone_e164,
           wa_jid,
           stage_id,
           assignee_kind,
           assignee_user_id,
           model_interest_id,
           lost_reason_id,
           lost_at,
           lost_variant_id,
           lost_back_in_stock_alert
         )
         values (
           $1,
           'Restock Integration Contact',
           $2,
           $3,
           (select id from public.pipeline_stages where system_kind = 'lost'),
           'user',
           $4,
           $5,
           (select id from public.lost_reasons where system_kind = 'unavailable'),
           pg_catalog.now(),
           $6,
           true
         )`,
        [
          contactId,
          phone,
          `${phone.slice(1)}@s.whatsapp.net`,
          sellerId,
          productId,
          variantId,
        ],
      );
      const jobId = await enqueueTestJob(
        'back-in-stock',
        'inventory.back_in_stock',
        { variant_id: variantId },
      );

      await runner.start();
      const completed = await waitForJob(jobId, (job) => job.status === 'done');
      const task = await pool.query<{
        id: string;
        title: string;
        priority: string;
        variant_id: string;
      }>(
        `select id, title, priority::text as priority, variant_id
         from public.tasks
         where contact_id = $1
           and origin = 'back_in_stock'::public.task_origin`,
        [contactId],
      );
      const notification = await pool.query<{
        title: string;
        body: string;
        link: string;
      }>(
        `select title, body, link
         from public.notifications
         where user_id = $1 and type = 'back_in_stock'`,
        [sellerId],
      );

      expect(completed.status).toBe('done');
      expect(task.rows).toEqual([
        {
          id: expect.any(String),
          title: `${model} Azul voltou ao estoque`,
          priority: 'high',
          variant_id: variantId,
        },
      ]);
      expect(notification.rows).toEqual([
        {
          title: `${model} Azul voltou ao estoque`,
          body: 'Avisar 1 cliente(s) perdido(s) por modelo ou cor indisponível',
          link: `/tarefas?tarefa=${task.rows[0]?.id}`,
        },
      ]);
    } finally {
      await runner.stop();
      await pool.query('delete from public.notifications where user_id = $1', [
        sellerId,
      ]);
      await pool.query('delete from public.tasks where contact_id = $1', [
        contactId,
      ]);
      await pool.query('delete from public.contacts where id = $1', [
        contactId,
      ]);
      await pool.query('delete from public.product_variants where id = $1', [
        variantId,
      ]);
      await pool.query('delete from public.products where id = $1', [
        productId,
      ]);
      await pool.query('delete from auth.users where id = $1', [sellerId]);
    }
  });
});
