import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import type { ConnectionState } from './channel/types.js';

export type WorkerHeartbeatOptions = {
  pool: Pool;
  workerId: string;
  appEnv: string;
  intervalMs: number;
  logger: Logger;
  hasLock: () => boolean;
  channelStatus: () => ConnectionState | null;
};

export class WorkerHeartbeat {
  private readonly eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
  private readonly startedAt = new Date();
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<void> | null = null;
  private lastBeat: Date | null = null;

  constructor(private readonly options: WorkerHeartbeatOptions) {}

  get lastBeatAt(): Date | null {
    return this.lastBeat;
  }

  async start(): Promise<void> {
    if (this.timer) return;
    this.eventLoopDelay.enable();
    await this.beatNow();
    this.timer = setInterval(
      () => void this.beatNow(),
      this.options.intervalMs,
    );
    this.timer.unref();
  }

  async beatNow(): Promise<void> {
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.writeHeartbeat()
      .catch((error: unknown) => {
        this.options.logger.error(
          { err: error, workerId: this.options.workerId },
          'Unable to write worker heartbeat',
        );
      })
      .finally(() => {
        this.inFlight = null;
      });

    return this.inFlight;
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.eventLoopDelay.disable();
    await this.inFlight;
  }

  abort(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.eventLoopDelay.disable();
  }

  private async writeHeartbeat(): Promise<void> {
    const { rows: queueRows } = await this.options.pool.query<{
      queue_depth: number;
    }>(
      `select count(*)::integer as queue_depth
       from public.jobs
       where status = 'pending'::public.job_status
         and run_at <= pg_catalog.now()`,
    );
    const meanDelayNs = this.eventLoopDelay.mean;
    const loopLagMs = Number.isFinite(meanDelayNs)
      ? Math.max(0, Math.round(meanDelayNs / 1_000_000))
      : 0;
    const { rows } = await this.options.pool.query<{ last_beat_at: Date }>(
      `insert into public.worker_heartbeats (
         worker_id,
         app_env,
         started_at,
         last_beat_at,
         has_lock,
         queue_depth,
         loop_lag_ms,
         channel_status,
         details
       )
       values (
         $1,
         $2,
         $3,
         pg_catalog.now(),
         $4,
         $5,
         $6,
         $7,
         '{}'::jsonb
       )
       on conflict (worker_id) do update set
         app_env = excluded.app_env,
         started_at = excluded.started_at,
         last_beat_at = excluded.last_beat_at,
         has_lock = excluded.has_lock,
         queue_depth = excluded.queue_depth,
         loop_lag_ms = excluded.loop_lag_ms,
         channel_status = excluded.channel_status,
         details = excluded.details
       returning last_beat_at`,
      [
        this.options.workerId,
        this.options.appEnv,
        this.startedAt,
        this.options.hasLock(),
        queueRows[0]?.queue_depth ?? 0,
        loopLagMs,
        this.options.channelStatus(),
      ],
    );

    this.lastBeat = rows[0]?.last_beat_at ?? new Date();
  }
}
