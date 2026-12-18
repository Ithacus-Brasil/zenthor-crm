// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemMonitorPanel } from './system-monitor-panel';
import type { SystemStatus } from '@/lib/settings/system-status';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

afterEach(cleanup);

const now = '2026-12-14T12:00:00.000Z';

function status(overrides: Partial<SystemStatus> = {}): SystemStatus {
  return {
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
    ...overrides,
  };
}

function activeWorker(ageMs: number) {
  return {
    worker_id: 'worker-1',
    app_env: 'local',
    started_at: now,
    last_beat_at: new Date(Date.parse(now) - ageMs).toISOString(),
    has_lock: true,
    queue_depth: 2,
    loop_lag_ms: 15,
    channel_status: 'disconnected',
  };
}

describe('SystemMonitorPanel', () => {
  it.each([
    [60_000, 'Funcionando'],
    [60_001, 'Atrasado'],
    [300_000, 'Atrasado'],
    [300_001, 'Parado'],
  ] as const)(
    'shows the expected badge for a heartbeat %i ms old (%s)',
    (ageMs, label) => {
      render(
        <SystemMonitorPanel
          status={status({ workers: [activeWorker(ageMs)] })}
        />,
      );

      expect(screen.getByText(label)).toBeTruthy();
    },
  );

  it('computes the last-signal label from the RPC time', () => {
    render(
      <SystemMonitorPanel
        status={status({ workers: [activeWorker(12_000)] })}
      />,
    );

    expect(screen.getByText('Último sinal há 12 s')).toBeTruthy();
  });

  it('shows stopped and empty states when there are no workers or failures', () => {
    render(<SystemMonitorPanel status={status()} />);

    expect(screen.getByText('Parado')).toBeTruthy();
    expect(screen.getByText('Nenhum servidor ativo.')).toBeTruthy();
    expect(screen.getByText('Nenhuma falha recente.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows an unknown WhatsApp status when the server is stopped', () => {
    render(
      <SystemMonitorPanel
        status={status({
          workers: [activeWorker(300_001)],
          channel: {
            label: 'WhatsApp principal',
            phone_e164: '+5511999999999',
            status: 'connected',
            last_connected_at: '2026-12-14T11:00:00.000Z',
            disconnected_since: null,
            last_error: null,
          },
        })}
      />,
    );

    expect(screen.getByText('Parado')).toBeTruthy();
    expect(screen.getByText('Sem sinal do servidor')).toBeTruthy();
    expect(
      screen.getByText(
        'Status desconhecido enquanto o servidor de mensagens estiver parado.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Conectado')).toBeNull();
    expect(screen.getByText('+5511999999999')).toBeTruthy();
    expect(screen.getByText('Última conexão')).toBeTruthy();
  });

  it('shows only active alerts with their store-local start time', () => {
    render(
      <SystemMonitorPanel
        status={status({
          alerts: [
            {
              kind: 'whatsapp_down',
              active_since: '2026-12-14T14:30:00.000Z',
              notified_at: now,
              resolved_at: null,
            },
            {
              kind: 'worker_down',
              active_since: null,
              notified_at: null,
              resolved_at: null,
            },
          ],
        })}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain(
      'WhatsApp desconectado há mais de 5 minutos',
    );
    expect(screen.getByRole('alert').textContent).toContain('desde 11:30');
    expect(screen.queryByText('Servidor de mensagens parado')).toBeNull();
  });
});
