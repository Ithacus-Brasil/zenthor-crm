import { z } from 'zod';

export const systemStatusSchema = z.object({
  now: z.string(),
  workers: z.array(
    z.object({
      worker_id: z.string(),
      app_env: z.string(),
      started_at: z.string(),
      last_beat_at: z.string(),
      has_lock: z.boolean(),
      queue_depth: z.number().int(),
      loop_lag_ms: z.number().int(),
      channel_status: z.string().nullable(),
    }),
  ),
  channel: z.object({
    label: z.string().nullable(),
    phone_e164: z.string().nullable(),
    status: z
      .enum([
        'disconnected',
        'qr_pending',
        'connecting',
        'connected',
        'logged_out',
      ])
      .nullable(),
    last_connected_at: z.string().nullable(),
    disconnected_since: z.string().nullable(),
    last_error: z.string().nullable(),
  }),
  jobs: z.object({
    pending: z.number().int().nonnegative(),
    due: z.number().int().nonnegative(),
    running: z.number().int().nonnegative(),
    failed_24h: z.number().int().nonnegative(),
    recent_failures: z.array(
      z.object({
        type: z.string(),
        last_error: z.string().nullable(),
        attempts: z.number().int().nonnegative(),
        updated_at: z.string(),
      }),
    ),
  }),
  alerts: z.array(
    z.object({
      kind: z.enum(['whatsapp_down', 'worker_down']),
      active_since: z.string().nullable(),
      notified_at: z.string().nullable(),
      resolved_at: z.string().nullable(),
    }),
  ),
});

export type SystemStatus = z.infer<typeof systemStatusSchema>;
export type SystemWorker = SystemStatus['workers'][number];
export type SystemAlert = SystemStatus['alerts'][number];
export type WorkerHealth = 'running' | 'delayed' | 'stopped';

export function parseSystemStatus(value: unknown): SystemStatus | null {
  const result = systemStatusSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function getWorkerHealth(
  worker: SystemWorker | null,
  now: string,
): WorkerHealth {
  if (!worker || !worker.has_lock) return 'stopped';

  const nowMs = Date.parse(now);
  const beatMs = Date.parse(worker.last_beat_at);
  if (!Number.isFinite(nowMs) || !Number.isFinite(beatMs)) return 'stopped';

  const ageMs = Math.max(0, nowMs - beatMs);
  if (ageMs <= 60_000) return 'running';
  if (ageMs <= 300_000) return 'delayed';
  return 'stopped';
}
