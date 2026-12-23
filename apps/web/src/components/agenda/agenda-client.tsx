'use client';

import { TIMEZONE, zonedLocalDayKey } from '@zenthor/core';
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
  agendaRange,
  agendaViewQueryValue,
  buildWeekDays,
  formatAgendaRange,
  getAdjacentAgendaDate,
} from '@/lib/agenda/calendar';
import type { AgendaView } from '@/lib/agenda/calendar';
import type { AgendaVisit, AgendaPageData } from '@/lib/agenda/page-data';
import { createClient } from '@/lib/supabase/client';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';
import { AgendaGrid } from './agenda-grid';
import { AgendaList } from './agenda-list';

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

const statusLegend = [
  { label: 'Confirmada', swatch: 'bg-marinho' },
  { label: 'Aguardando confirmação', swatch: 'bg-faixa' },
  { label: 'Compareceu', swatch: 'bg-verde' },
  { label: 'Não veio', swatch: 'bg-alerta' },
];

const emptyPeriodLabel: Record<AgendaView, string> = {
  day: 'Nenhuma visita neste dia',
  week: 'Nenhuma visita nesta semana',
  month: 'Nenhuma visita neste mês',
};

function periodIncludes(view: AgendaView, dayKey: string, today: string) {
  if (view === 'month') return dayKey.slice(0, 7) === today.slice(0, 7);
  const { start, end } = agendaRange(view, dayKey);
  return today >= start && today < end;
}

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
    // Phones open on the Day view unless the link already picks a view.
    if (searchParams.get('visao')) return;
    if (
      typeof window.matchMedia !== 'function' ||
      !window.matchMedia('(max-width: 767px)').matches
    )
      return;
    if (data.state.view === 'day') return;
    router.replace(agendaHref(data, searchParams, { view: 'day' }));
    // Only on first load: later view changes always set ?visao.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const today = zonedLocalDayKey(new Date(), TIMEZONE);
  const showToday = !periodIncludes(data.state.view, data.state.date, today);

  return (
    <section className="flex h-full min-h-0 flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="text-page-title text-marinho">Agenda</h1>
          <div className="flex items-center gap-1.5">
            <Button
              aria-label="Período anterior"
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
              size="sm"
              variant="secondary"
            />
            <Button
              aria-label="Próximo período"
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
              size="sm"
              variant="secondary"
            />
          </div>
          <p aria-live="polite" className="text-section-title text-marinho">
            {formatAgendaRange(
              data.state.view,
              data.state.date,
              data.state.view === 'week'
                ? buildWeekDays(data.state.date, data.hours, data.holidays)
                : undefined,
            )}
          </p>
          {showToday ? (
            <Button
              onClick={() => navigate({ date: today })}
              size="sm"
              type="button"
              variant="secondary"
            >
              Hoje
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select
            onValueChange={(seller) => navigate({ seller })}
            value={data.state.seller}
          >
            <SelectTrigger
              aria-label="Vendedor"
              className="w-auto min-w-36 text-size-label"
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
          <Button onClick={() => openCreate()} type="button" variant="primary">
            Agendar visita
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <ul
          aria-label="Legenda de status"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 text-meta"
        >
          {statusLegend.map((item) => (
            <li className="inline-flex items-center gap-1.5" key={item.label}>
              <span
                aria-hidden="true"
                className={cn('size-2.5 shrink-0 rounded-xs', item.swatch)}
              />
              {item.label}
            </li>
          ))}
        </ul>
        {data.visits.length === 0 ? (
          <p
            className={cn(
              'inline-flex items-center gap-1.5 text-meta',
              // The phone list already says so under each day.
              data.state.view !== 'month' && 'max-md:hidden',
            )}
            role="status"
          >
            <CalendarDays aria-hidden="true" size={14} />
            {emptyPeriodLabel[data.state.view]}
          </p>
        ) : null}
      </div>

      {data.state.view !== 'month' ? (
        <div className="md:hidden">
          <AgendaList
            data={data}
            onOpenVisit={setSelectedVisit}
            onSchedule={(date) => openCreate(date)}
          />
        </div>
      ) : null}

      <div
        className={cn(
          'min-h-0 flex-1',
          data.state.view !== 'month' && 'max-md:hidden',
        )}
        ref={gridAreaRef}
      >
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
          canScheduleUnassigned={data.canScheduleUnassigned}
          currentUserId={data.currentUserId}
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
