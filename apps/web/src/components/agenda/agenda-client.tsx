'use client';

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { VisitDetails } from '@/components/visits/visit-details';
import { VisitDialog } from '@/components/visits/visit-dialog';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  agendaViewQueryValue,
  buildWeekDays,
  formatAgendaRange,
  getAdjacentAgendaDate,
} from '@/lib/agenda/calendar';
import type { AgendaVisit, AgendaPageData } from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';
import { AgendaGrid } from './agenda-grid';

type VisitDialogState =
  | { date?: string; mode: 'create'; time?: string }
  | { mode: 'reschedule'; visit: AgendaVisit }
  | null;

function agendaHref(
  data: AgendaPageData,
  search: URLSearchParams,
  next: Partial<AgendaPageData['state']>,
) {
  const state = { ...data.state, ...next };
  const params = new URLSearchParams(search.toString());
  params.set('visao', agendaViewQueryValue(state.view));
  params.set('data', state.date);
  params.set('vendedor', state.seller);
  return `/agenda?${params.toString()}`;
}

const viewOptions = [
  { value: 'day', label: ptBR.agenda.view.day },
  { value: 'week', label: ptBR.agenda.view.week },
  { value: 'month', label: ptBR.agenda.view.month },
];

export function AgendaClient({ data }: { data: AgendaPageData }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const gridAreaRef = useRef<HTMLDivElement>(null);
  const [gridAreaHeight, setGridAreaHeight] = useState(0);
  const [visitDialog, setVisitDialog] = useState<VisitDialogState>(null);
  const [selectedVisit, setSelectedVisit] = useState<AgendaVisit | null>(null);
  const dialogOpenRef = useRef(false);
  const refreshQueued = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  dialogOpenRef.current = visitDialog !== null || selectedVisit !== null;

  useEffect(() => {
    const gridArea = gridAreaRef.current;
    if (!gridArea) return;

    const measureHeight = () => setGridAreaHeight(gridArea.clientHeight);
    measureHeight();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measureHeight);
    observer.observe(gridArea);

    return () => observer.disconnect();
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (dialogOpenRef.current) {
      refreshQueued.current = true;
      return;
    }
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      if (dialogOpenRef.current) {
        refreshQueued.current = true;
        return;
      }
      refreshQueued.current = false;
      router.refresh();
    }, 500);
  }, [router]);

  useEffect(() => {
    const channel = supabase
      .channel('agenda-visits')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'visits' },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [scheduleRefresh, supabase]);

  useEffect(() => {
    if (
      !dialogOpenRef.current &&
      refreshQueued.current &&
      !refreshTimer.current
    ) {
      scheduleRefresh();
    }
  }, [scheduleRefresh, selectedVisit, visitDialog]);

  useEffect(() => {
    if (!selectedVisit) return;
    const refreshed = data.visits.find(({ id }) => id === selectedVisit.id);
    if (refreshed && refreshed !== selectedVisit) {
      setSelectedVisit(refreshed);
    }
  }, [data.visits, selectedVisit]);

  function navigate(next: Partial<AgendaPageData['state']>) {
    router.push(agendaHref(data, searchParams, next));
  }

  function openCreate(date?: string, time?: string) {
    setSelectedVisit(null);
    setVisitDialog({ mode: 'create', date, time });
  }

  function closeDetails(open: boolean) {
    if (!open) setSelectedVisit(null);
  }

  function closeVisitDialog(open: boolean) {
    if (!open) setVisitDialog(null);
  }

  return (
    <section className="flex h-full min-h-0 flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="mr-2 text-2xl font-bold text-marinho">Agenda</h1>
          <Button
            aria-label="Período anterior"
            className="size-8"
            onClick={() =>
              navigate({
                date: getAdjacentAgendaDate(
                  data.state.view,
                  data.state.date,
                  -1,
                ),
              })
            }
            iconOnly={ChevronLeft}
            variant="secondary"
          />
          <Button
            aria-label="Próximo período"
            className="size-8"
            onClick={() =>
              navigate({
                date: getAdjacentAgendaDate(
                  data.state.view,
                  data.state.date,
                  1,
                ),
              })
            }
            iconOnly={ChevronRight}
            variant="secondary"
          />
          <p className="ml-1 text-size-body font-semibold text-marinho">
            {formatAgendaRange(
              data.state.view,
              data.state.date,
              data.state.view === 'week'
                ? buildWeekDays(data.state.date, data.hours, data.holidays)
                : undefined,
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            onValueChange={(seller) => navigate({ seller })}
            value={data.state.seller}
          >
            <SelectTrigger
              aria-label="Vendedor"
              className="h-9 w-45 bg-branco text-size-label"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Vendedor: todos</SelectItem>
              {data.profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SegmentedControl
            aria-label={ptBR.agenda.view.ariaLabel}
            onValueChange={(view) =>
              navigate({ view: view as AgendaPageData['state']['view'] })
            }
            options={viewOptions}
            value={data.state.view}
          />
          <Button
            onClick={() => openCreate()}
            type="button"
            variant="primary"
            iconLeft={CalendarDays}
          >
            Agendar visita
          </Button>
        </div>
      </header>

      <div
        aria-label="Legenda de status"
        className="flex flex-wrap items-center gap-x-5 gap-y-2 text-size-caption text-texto2"
      >
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-marinho" />
          Confirmada
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-faixa" />
          Aguardando confirmação
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-verde" />
          Compareceu
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-alerta" />
          Não veio
        </span>
      </div>

      <div className="min-h-0 flex-1" ref={gridAreaRef}>
        <AgendaGrid
          availableHeight={gridAreaHeight}
          data={data}
          onJumpToDay={(date) => navigate({ date, view: 'day' })}
          onOpenVisit={setSelectedVisit}
          onSchedule={openCreate}
        />
      </div>

      {visitDialog ? (
        <VisitDialog
          canReassign={data.canReassign}
          currentUserId={data.currentUserId}
          defaultM6Enabled={data.defaultM6Enabled}
          holidays={data.holidays}
          hours={data.hours}
          initialDate={
            visitDialog.mode === 'create' ? visitDialog.date : undefined
          }
          initialTime={
            visitDialog.mode === 'create' ? visitDialog.time : undefined
          }
          m5At={data.m5At}
          m5Enabled={data.m5Enabled}
          m6MinutesBefore={data.m6MinutesBefore}
          mode={visitDialog.mode}
          onOpenChange={closeVisitDialog}
          onSuccess={() => {
            setVisitDialog(null);
            router.refresh();
          }}
          open
          profiles={data.profiles}
          products={data.products}
          visit={
            visitDialog.mode === 'reschedule' ? visitDialog.visit : undefined
          }
        />
      ) : null}
      {selectedVisit ? (
        <VisitDetails
          onOpenChange={closeDetails}
          onReschedule={() => {
            const visit = selectedVisit;
            setSelectedVisit(null);
            setVisitDialog({ mode: 'reschedule', visit });
          }}
          onUpdated={() => {
            router.refresh();
          }}
          open
          visit={selectedVisit}
        />
      ) : null}
    </section>
  );
}
