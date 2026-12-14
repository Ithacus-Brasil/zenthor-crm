import { describe, expect, it } from 'vitest';
import {
  getWorkerHealth,
  parseSystemStatus,
  type SystemWorker,
} from './system-status';

const now = '2026-12-14T12:00:00.000Z';

function worker(ageMs: number): SystemWorker {
  return {
    worker_id: 'worker-1',
    app_env: 'local',
    started_at: now,
    last_beat_at: new Date(Date.parse(now) - ageMs).toISOString(),
    has_lock: true,
    queue_depth: 0,
    loop_lag_ms: 0,
    channel_status: null,
  };
}

describe('getWorkerHealth', () => {
  it.each([
    [60_000, 'running'],
    [60_001, 'delayed'],
    [300_000, 'delayed'],
    [300_001, 'stopped'],
  ] as const)('classifies a %i ms heartbeat as %s', (ageMs, expected) => {
    expect(getWorkerHealth(worker(ageMs), now)).toBe(expected);
  });

  it('treats a missing or standby worker as stopped', () => {
    expect(getWorkerHealth(null, now)).toBe('stopped');
    expect(getWorkerHealth({ ...worker(0), has_lock: false }, now)).toBe(
      'stopped',
    );
  });

  it('parses a complete status payload and rejects an incomplete one', () => {
    expect(
      parseSystemStatus({
        now,
        workers: [],
        channel: {
          label: 'WhatsApp principal',
          phone_e164: null,
          status: 'disconnected',
          last_connected_at: null,
          disconnected_since: null,
          last_error: null,
        },
        jobs: {
          pending: 0,
          due: 0,
          running: 0,
          failed_24h: 0,
          recent_failures: [],
        },
        alerts: [],
      }),
    ).not.toBeNull();
    expect(parseSystemStatus({ now, workers: [] })).toBeNull();
  });
});
