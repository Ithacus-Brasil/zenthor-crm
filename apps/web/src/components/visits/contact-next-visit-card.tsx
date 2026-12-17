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
      <Card className="border-fio bg-branco p-5">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          Próxima visita
        </h2>
        {visit && date ? (
          <>
            <div className="mt-4 flex items-center gap-3">
              <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-card bg-marinho text-branco">
                <span className="text-size-caption font-semibold uppercase">
                  {date.weekday}
                </span>
                <span className="text-size-metric font-bold leading-7">
                  {date.day}
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-size-body font-semibold text-marinho">
                  {formatAgendaTime(visit.starts_at)} · {visitHeadline(visit)}
                </p>
                <p className="mt-1 text-size-caption text-texto2">
                  {visit.productModel ?? 'Sem modelo'} · com{' '}
                  {visit.sellerName ?? '—'}
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-fio pt-3 text-size-caption text-texto2">
              <p>
                Confirmação:{' '}
                {confirmation
                  ? automationMessageStatusLabel(
                      confirmation.status,
                      confirmation.skip_reason,
                      confirmation.scheduled_for,
                      confirmation.updated_at,
                    )
                  : 'não agendada'}
              </p>
              <p>
                Lembrete {data.m6MinutesBefore} min antes (opcional):{' '}
                {reminder
                  ? automationMessageStatusLabel(
                      reminder.status,
                      reminder.skip_reason,
                      reminder.scheduled_for,
                      reminder.updated_at,
                    )
                  : visit.send_reminder_m6
                    ? 'agendada'
                    : 'desligado'}
              </p>
              <p>Se não vier: Tarefa de reagendamento</p>
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                className="flex-1"
                onClick={openRescheduleDialog}
                size="sm"
                type="button"
                variant="secondary"
              >
                Remarcar
              </Button>
              <Button
                className="flex-1"
                onClick={() => {
                  setSelectedVisit(visit);
                  setDetailsOpen(true);
                }}
                size="sm"
                type="button"
              >
                Registrar visita
              </Button>
            </div>
          </>
        ) : (
          <div className="mt-4">
            <p className="text-size-label text-texto2">
              Nenhuma visita agendada.
            </p>
            {canSchedule ? (
              <Button
                className="mt-3 w-full gap-2"
                onClick={openCreateDialog}
                size="sm"
                type="button"
                variant="secondary"
                iconLeft={CalendarPlus}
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
