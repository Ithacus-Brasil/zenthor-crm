'use client';

import { formatDateTimeBR } from '@zenthor/core';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  getWorkerHealth,
  type SystemAlert,
  type SystemStatus,
  type WorkerHealth,
} from '@/lib/settings/system-status';

const healthLabel: Record<WorkerHealth, string> = {
  running: ptBR.settings.system.workerRunning,
  delayed: ptBR.settings.system.workerDelayed,
  stopped: ptBR.settings.system.workerStopped,
};

function relativeTime(value: string, now: string) {
  const ageSeconds = Math.max(
    0,
    Math.floor((Date.parse(now) - Date.parse(value)) / 1000),
  );
  if (!Number.isFinite(ageSeconds)) return ptBR.settings.system.noError;
  if (ageSeconds < 60) return ptBR.settings.system.secondsAgo(ageSeconds);
  if (ageSeconds < 3600) {
    return ptBR.settings.system.minutesAgo(Math.floor(ageSeconds / 60));
  }
  return ptBR.settings.system.hoursAgo(Math.floor(ageSeconds / 3600));
}

function clockTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(value));
}

function alertTitle(alert: SystemAlert) {
  return alert.kind === 'whatsapp_down'
    ? ptBR.settings.system.whatsappAlertTitle
    : ptBR.settings.system.workerAlertTitle;
}

function statusTone(tone: 'running' | 'delayed' | 'stopped') {
  if (tone === 'running') {
    return {
      badge: 'border-verde/25 bg-verde/8 text-marinho',
      dot: 'bg-verde',
    };
  }
  if (tone === 'delayed') {
    return {
      badge: 'border-atencao/20 bg-atencao/8 text-atencao',
      dot: 'bg-atencao',
    };
  }
  return {
    badge: 'border-alerta/20 bg-alerta/8 text-alerta',
    dot: 'bg-alerta',
  };
}

function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: 'running' | 'delayed' | 'stopped';
}) {
  const colors = statusTone(tone);

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${colors.badge}`}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${colors.dot}`}
      />
      {label}
    </span>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-[13px] text-texto2">{label}</dt>
      <dd className="text-right text-[13px] font-medium text-marinho">
        {value}
      </dd>
    </div>
  );
}

export function SystemMonitorPanel({ status }: { status: SystemStatus }) {
  const router = useRouter();

  useEffect(() => {
    const interval = window.setInterval(() => router.refresh(), 15_000);
    return () => window.clearInterval(interval);
  }, [router]);

  const activeAlerts = status.alerts.filter(
    (alert) => alert.active_since !== null,
  );
  const activeWorker = status.workers.find((worker) => worker.has_lock) ?? null;
  const otherWorkers = status.workers.filter(
    (worker) => worker.worker_id !== activeWorker?.worker_id,
  );
  const serverHealth = getWorkerHealth(activeWorker, status.now);
  const channel = status.channel;
  const channelStatus = channel.status;
  const channelTone =
    channelStatus === 'connected'
      ? 'running'
      : channelStatus === 'connecting' || channelStatus === 'qr_pending'
        ? 'delayed'
        : 'stopped';
  const channelLabel = channelStatus
    ? {
        connected: ptBR.settings.system.connected,
        connecting: ptBR.settings.system.connecting,
        qr_pending: ptBR.settings.system.waitingForQr,
        disconnected: ptBR.settings.system.disconnected,
        logged_out: ptBR.settings.system.loggedOut,
      }[channelStatus]
    : ptBR.settings.system.channelUnknown;
  const channelDisplayLabel =
    serverHealth === 'stopped'
      ? ptBR.settings.system.noServerSignal
      : channelLabel;
  const channelDisplayTone =
    serverHealth === 'stopped' ? 'delayed' : channelTone;
  const numberFormatter = new Intl.NumberFormat('pt-BR');

  return (
    <div className="w-full space-y-6">
      {activeAlerts.length > 0 ? (
        <section
          aria-label={ptBR.settings.system.activeAlerts}
          className="space-y-3"
        >
          <h2 className="text-[15px] font-semibold leading-[1.35] text-marinho">
            {ptBR.settings.system.activeAlerts}
          </h2>
          {activeAlerts.map((alert) => (
            <div
              className="flex items-start gap-3 rounded-card border border-alerta/20 bg-alerta/8 p-4 text-alerta"
              key={alert.kind}
              role="alert"
            >
              <CircleAlert
                aria-hidden="true"
                className="mt-0.5 shrink-0"
                size={18}
              />
              <div>
                <p className="text-sm font-semibold">{alertTitle(alert)}</p>
                <p className="mt-1 text-[13px]">
                  {ptBR.settings.system.alertSince(
                    alert.active_since
                      ? clockTime(alert.active_since)
                      : ptBR.settings.system.noError,
                  )}
                </p>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="rounded-card border-fio bg-branco">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <CardTitle className="text-[15px] font-semibold leading-[1.35]">
                {ptBR.settings.system.serverTitle}
              </CardTitle>
              <StatusBadge
                label={healthLabel[serverHealth]}
                tone={serverHealth}
              />
            </div>
          </CardHeader>
          <CardContent>
            {activeWorker ? (
              <>
                <p className="text-sm font-medium text-marinho">
                  {activeWorker.worker_id}
                </p>
                <p className="mt-1 text-[13px] text-texto2">
                  {ptBR.settings.system.lastSignal(
                    relativeTime(activeWorker.last_beat_at, status.now),
                  )}
                </p>
                <dl className="mt-4 space-y-3">
                  <MetricRow
                    label={ptBR.settings.system.environment}
                    value={activeWorker.app_env}
                  />
                  <MetricRow
                    label={ptBR.settings.system.startedAt}
                    value={formatDateTimeBR(activeWorker.started_at)}
                  />
                  <MetricRow
                    label={ptBR.settings.system.queueDepth}
                    value={numberFormatter.format(activeWorker.queue_depth)}
                  />
                  <MetricRow
                    label={ptBR.settings.system.loopLag}
                    value={ptBR.settings.system.loopLagValue(
                      numberFormatter.format(activeWorker.loop_lag_ms),
                    )}
                  />
                </dl>
              </>
            ) : (
              <p className="text-[13px] text-texto2">
                {ptBR.settings.system.noActiveWorker}
              </p>
            )}
            {otherWorkers.length > 0 ? (
              <div className="mt-4 border-t border-fio pt-3">
                <h3 className="text-[12px] font-medium text-texto2">
                  {ptBR.settings.system.otherWorkers}
                </h3>
                <ul className="mt-2 space-y-2">
                  {otherWorkers.map((worker) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-texto2"
                      key={worker.worker_id}
                    >
                      <span>
                        {worker.worker_id} · {worker.app_env}
                      </span>
                      <span>
                        {ptBR.settings.system.lastSignal(
                          relativeTime(worker.last_beat_at, status.now),
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="rounded-card border-fio bg-branco">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <CardTitle className="text-[15px] font-semibold leading-[1.35]">
                {ptBR.settings.system.whatsappTitle}
              </CardTitle>
              <StatusBadge
                label={channelDisplayLabel}
                tone={channelDisplayTone}
              />
            </div>
          </CardHeader>
          <CardContent>
            {serverHealth === 'stopped' ? (
              <p className="mb-3 text-[12px] text-texto2">
                {ptBR.settings.system.channelStatusUnknownWhileServerStopped}
              </p>
            ) : null}
            {channel.label ? (
              <p className="text-sm font-medium text-marinho">
                {channel.label}
              </p>
            ) : null}
            <dl className="mt-4 space-y-3">
              <MetricRow
                label={ptBR.settings.whatsapp.phone}
                value={channel.phone_e164 ?? ptBR.settings.system.noPhone}
              />
              <MetricRow
                label={ptBR.settings.whatsapp.lastConnected}
                value={
                  channel.last_connected_at
                    ? formatDateTimeBR(channel.last_connected_at)
                    : ptBR.settings.system.neverConnected
                }
              />
              <MetricRow
                label={ptBR.settings.system.disconnectedSince}
                value={
                  channel.disconnected_since
                    ? `${formatDateTimeBR(channel.disconnected_since)} · ${relativeTime(channel.disconnected_since, status.now)}`
                    : ptBR.settings.system.noError
                }
              />
            </dl>
            {channel.last_error ? (
              <p className="mt-3 break-words rounded-control bg-alerta/8 p-3 text-[13px] text-alerta">
                <span className="font-medium">
                  {ptBR.settings.whatsapp.lastError}:{' '}
                </span>
                {channel.last_error}
              </p>
            ) : null}
            <Link
              className="mt-4 inline-flex text-[13px] font-medium text-marinho underline underline-offset-2"
              href="/ajustes/whatsapp"
            >
              {ptBR.settings.system.openWhatsappSettings}
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-card border-fio bg-branco">
        <CardHeader>
          <CardTitle className="text-[15px] font-semibold leading-[1.35]">
            {ptBR.settings.system.jobsTitle}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <MetricRow
              label={ptBR.settings.system.pendingJobs}
              value={numberFormatter.format(status.jobs.pending)}
            />
            <MetricRow
              label={ptBR.settings.system.dueJobs}
              value={numberFormatter.format(status.jobs.due)}
            />
            <MetricRow
              label={ptBR.settings.system.runningJobs}
              value={numberFormatter.format(status.jobs.running)}
            />
            <MetricRow
              label={ptBR.settings.system.failedJobs}
              value={numberFormatter.format(status.jobs.failed_24h)}
            />
          </dl>
          <div className="mt-5 border-t border-fio pt-4">
            <h3 className="text-[13px] font-semibold text-marinho">
              {ptBR.settings.system.recentFailures}
            </h3>
            {status.jobs.recent_failures.length === 0 ? (
              <p className="mt-3 text-[13px] text-texto2">
                {ptBR.settings.system.noFailures}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-[13px]">
                  <thead className="bg-fundo text-[12px] font-medium text-texto2">
                    <tr>
                      <th className="px-3 py-2">
                        {ptBR.settings.system.failureType}
                      </th>
                      <th className="px-3 py-2">
                        {ptBR.settings.system.failureError}
                      </th>
                      <th className="px-3 py-2">
                        {ptBR.settings.system.failureAttempts}
                      </th>
                      <th className="px-3 py-2">
                        {ptBR.settings.system.failureWhen}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {status.jobs.recent_failures.map((failure, index) => (
                      <tr
                        className="border-t border-fio align-top"
                        key={`${failure.type}-${failure.updated_at}-${index}`}
                      >
                        <td className="px-3 py-2 font-medium text-marinho">
                          {failure.type}
                        </td>
                        <td className="max-w-sm break-words px-3 py-2 text-texto2">
                          {failure.last_error ?? ptBR.settings.system.noError}
                        </td>
                        <td className="px-3 py-2 text-texto2">
                          {numberFormatter.format(failure.attempts)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-texto2">
                          {formatDateTimeBR(failure.updated_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="mt-4 text-[12px] text-texto2">
            {ptBR.settings.system.refreshNote}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
