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

function m5TimeLabel(value: string) {
  const [hour, minute] = value.split(':');
  return `${Number(hour)}h${minute === '00' ? '' : minute}`;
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
  const m5Automatic =
    confirmation?.status === 'scheduled' || confirmation?.status === 'sent';
  const date = visit ? dateBlock(visit.starts_at) : null;
  const confirmationTime = m5TimeLabel(data.m5At);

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
        <h2 className="text-[15px] font-semibold text-marinho">
          Próxima visita
        </h2>
        {visit && date ? (
          <>
            <div className="mt-4 flex items-center gap-3">
              <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-card bg-marinho text-branco">
                <span className="text-[11px] font-semibold uppercase">
                  {date.weekday}
                </span>
                <span className="text-[22px] font-bold leading-7">
                  {date.day}
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-marinho">
                  {formatAgendaTime(visit.starts_at)} · {visitHeadline(visit)}
                </p>
                <p className="mt-1 text-[12px] text-texto2">
                  {visit.productModel ?? 'Sem modelo'} · com{' '}
                  {visit.sellerName ?? '—'}
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-fio pt-3 text-[12px] text-texto2">
              <p>
                Confirmação às {confirmationTime} do dia:{' '}
                {m5Automatic ? 'Automática' : '—'}
              </p>
              <p>
                Lembrete 30 min antes (opcional):{' '}
                {visit.send_reminder_m6 ? 'Ligado' : 'Desligado'}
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
            <p className="text-[13px] text-texto2">Nenhuma visita agendada.</p>
            {canSchedule ? (
              <Button
                className="mt-3 w-full gap-2"
                onClick={openCreateDialog}
                size="sm"
                type="button"
                variant="secondary"
              >
                <CalendarPlus aria-hidden="true" size={16} />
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
