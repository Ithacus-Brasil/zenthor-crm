'use client';

import { TIMEZONE } from '@zenthor/core';
import { CalendarPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { VisitDetails } from '@/components/visits/visit-details';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { formatAgendaTime } from '@/lib/agenda/calendar';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import { automationMessageStatusLabel } from '@/lib/visits/automation-status';
import type { VisitContactOption } from '@/lib/visits/types';

type ContactNextVisitCardProps = {
  canSchedule?: boolean;
  contact: VisitContactOption;
  data: VisitDialogData;
  visit: AgendaVisit | null;
};

function dateBlock(value: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    timeZone: TIMEZONE,
  }).formatToParts(new Date(value));
  const weekday = parts
    .find((part) => part.type === 'weekday')
    ?.value.replace(/\.$/, '')
    .toLocaleUpperCase('pt-BR');
  const day = parts.find((part) => part.type === 'day')?.value;
  return { day, weekday };
}

function hourLabel(value: string) {
  const [hours = '', minutes = '00'] = value.split(':');
  const hour = String(Number(hours));
  return minutes === '00' ? `${hour}h` : `${hour}h${minutes}`;
}

function capitalize(value: string) {
  return value
    ? value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1)
    : value;
}

function VisitInfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-size-label">
      <dt className="min-w-0 text-texto2">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-marinho">{value}</dd>
    </div>
  );
}

function visitHeadline(visit: AgendaVisit) {
  return (
    visit.notes
      ?.split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? 'Visita'
  );
}

export function ContactNextVisitCard({
  canSchedule = true,
  contact,
  data,
  visit,
}: ContactNextVisitCardProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [rescheduleVisit, setRescheduleVisit] = useState<AgendaVisit | null>(
    null,
  );
  const [selectedVisit, setSelectedVisit] = useState<AgendaVisit | null>(visit);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    if (visit) setSelectedVisit(visit);
  }, [visit]);

  const confirmation = visit?.scheduledMessages.find(
    ({ code }) => code === 'M5',
  );
  const reminder = visit?.scheduledMessages.find(({ code }) => code === 'M6');
  const date = visit ? dateBlock(visit.starts_at) : null;

  function openCreateDialog() {
    setRescheduleVisit(null);
    setDialogOpen(true);
  }

  function openRescheduleDialog() {
    if (!visit) return;
    setRescheduleVisit(visit);
    setDetailsOpen(false);
    setDialogOpen(true);
  }

  return (
    <>
      <Card className="px-5 py-4.5">
        <h2 className="text-size-body font-semibold text-marinho">
          Próxima visita
        </h2>
        {visit && date ? (
          <>
            <div className="mt-3 flex items-center gap-3.5">
              <div className="flex h-14 w-13 shrink-0 flex-col items-center justify-center rounded-control bg-marinho text-branco">
                <span className="text-size-caption font-medium uppercase">
                  {date.weekday}
                </span>
                <span className="text-size-metric font-bold leading-6">
                  {date.day}
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-size-body font-semibold text-marinho">
                  {formatAgendaTime(visit.starts_at)} · {visitHeadline(visit)}
                </p>
                <p className="mt-0.5 truncate text-size-label text-texto2">
                  {visit.productModel ?? 'Sem modelo'} · com{' '}
                  {visit.sellerName ?? '—'}
                </p>
              </div>
            </div>
            <dl className="mt-3 space-y-3 border-t border-fio pt-3">
              <VisitInfoRow
                label={
                  data.m5Enabled
                    ? `Confirmação às ${hourLabel(data.m5At)} do dia`
                    : 'Confirmação'
                }
                value={capitalize(
                  confirmation
                    ? automationMessageStatusLabel(
                        confirmation.status,
                        confirmation.skip_reason,
                        confirmation.scheduled_for,
                        confirmation.updated_at,
                      )
                    : 'não agendada',
                )}
              />
              <VisitInfoRow
                label={`Lembrete ${data.m6MinutesBefore} min antes (opcional)`}
                value={capitalize(
                  reminder
                    ? automationMessageStatusLabel(
                        reminder.status,
                        reminder.skip_reason,
                        reminder.scheduled_for,
                        reminder.updated_at,
                      )
                    : visit.send_reminder_m6
                      ? 'agendada'
                      : 'desligado',
                )}
              />
              <VisitInfoRow
                label="Se não vier"
                value="Tarefa de reagendamento"
              />
            </dl>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                onClick={openRescheduleDialog}
                type="button"
                variant="secondary"
              >
                Remarcar
              </Button>
              <Button
                onClick={() => {
                  setSelectedVisit(visit);
                  setDetailsOpen(true);
                }}
                type="button"
                variant="secondary"
              >
                Registrar visita
              </Button>
            </div>
          </>
        ) : (
          <div className="mt-3">
            <p className="text-size-label text-texto2">
              Nenhuma visita agendada.
            </p>
            {canSchedule ? (
              <Button
                className="mt-3"
                iconLeft={CalendarPlus}
                onClick={openCreateDialog}
                type="button"
                variant="secondary"
              >
                Agendar visita
              </Button>
            ) : null}
          </div>
        )}
      </Card>

      {dialogOpen ? (
        <VisitDialog
          canReassign={data.canReassign}
          contact={contact}
          currentUserId={data.currentUserId}
          defaultM6Enabled={data.defaultM6Enabled}
          holidays={data.holidays}
          hours={data.hours}
          m5At={data.m5At}
          m5Enabled={data.m5Enabled}
          m6MinutesBefore={data.m6MinutesBefore}
          mode={rescheduleVisit ? 'reschedule' : 'create'}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) setRescheduleVisit(null);
          }}
          onSuccess={() => {
            setDialogOpen(false);
            setRescheduleVisit(null);
            router.refresh();
          }}
          open
          profiles={data.profiles}
          products={data.products}
          visit={rescheduleVisit ?? undefined}
        />
      ) : null}

      {selectedVisit ? (
        <VisitDetails
          onOpenChange={(open) => {
            setDetailsOpen(open);
            if (!open) setSelectedVisit(null);
          }}
          onReschedule={openRescheduleDialog}
          onUpdated={() => router.refresh()}
          open={detailsOpen}
          visit={selectedVisit}
        />
      ) : null}
    </>
  );
}
