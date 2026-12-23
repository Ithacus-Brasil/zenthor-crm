'use client';

import { TIMEZONE, zonedLocalDayKey } from '@zenthor/core';
import { Plus } from 'lucide-react';
import { DemoBadge } from '@/components/ui/demo-badge';
import { buildWeekDays, formatAgendaTime } from '@/lib/agenda/calendar';
import type { AgendaPageData, AgendaVisit } from '@/lib/agenda/page-data';
import { cn } from '@/lib/utils';
import { AccentBar, appearanceFor, visitName } from './agenda-grid';

function dayLabel(dayKey: string) {
  const label = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(new Date(`${dayKey}T12:00:00Z`))
    .replace('-feira', '');
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1);
}

/**
 * Phone layout for the Day and Week views: visits as a list grouped by day,
 * instead of an hour grid that only fits a day and a half on a phone.
 */
export function AgendaList({
  data,
  onOpenVisit,
  onSchedule,
}: {
  data: AgendaPageData;
  onOpenVisit: (visit: AgendaVisit) => void;
  onSchedule: (date: string) => void;
}) {
  const today = zonedLocalDayKey(new Date(), TIMEZONE);
  const dayKeys =
    data.state.view === 'day'
      ? [data.state.date]
      : buildWeekDays(data.state.date, data.hours, data.holidays).map(
          ({ date }) => date,
        );
  const visitsByDay = new Map<string, AgendaVisit[]>();
  for (const visit of [...data.visits].sort((left, right) =>
    left.starts_at.localeCompare(right.starts_at),
  )) {
    const key = zonedLocalDayKey(new Date(visit.starts_at), TIMEZONE);
    visitsByDay.set(key, [...(visitsByDay.get(key) ?? []), visit]);
  }

  return (
    <div className="flex flex-col gap-4" data-testid="agenda-list">
      {dayKeys.map((dayKey) => {
        const visits = visitsByDay.get(dayKey) ?? [];
        const holiday = data.holidays.find(({ date }) => date === dayKey);

        return (
          <section aria-label={dayLabel(dayKey)} key={dayKey}>
            <header className="mb-2 flex items-center gap-2">
              <h2 className="text-size-label font-semibold text-marinho">
                {dayLabel(dayKey)}
              </h2>
              {dayKey === today ? (
                <span className="rounded-full bg-marinho px-2 py-px text-size-caption font-medium text-branco">
                  Hoje
                </span>
              ) : null}
              {holiday ? (
                <span className="truncate text-meta">{holiday.label}</span>
              ) : null}
              <button
                aria-label={`Agendar visita em ${dayLabel(dayKey)}`}
                className="ml-auto inline-flex size-8 items-center justify-center rounded-control text-texto2 hover:bg-faixa hover:text-marinho focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                onClick={() => onSchedule(dayKey)}
                type="button"
              >
                <Plus aria-hidden="true" size={16} />
              </button>
            </header>
            {visits.length === 0 ? (
              <p className="rounded-card border border-dashed border-fio px-3 py-3 text-meta">
                Nenhuma visita
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {visits.map((visit) => {
                  const appearance = appearanceFor(visit);
                  const time = formatAgendaTime(visit.starts_at);
                  const details = [visit.productModel, visit.sellerName]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={visit.id}>
                      <button
                        aria-label={`${visitName(visit)}, ${time}`}
                        className="group flex w-full min-w-0 items-stretch gap-3 text-left outline-none"
                        onClick={() => onOpenVisit(visit)}
                        type="button"
                      >
                        <span className="w-12 shrink-0 pt-2 text-size-label font-semibold tabular-nums text-marinho">
                          {time}
                        </span>
                        <span
                          className={cn(
                            'relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-control px-3 py-2 transition-button group-focus-visible:shadow-focus',
                            appearance.surface,
                            appearance.hover,
                          )}
                        >
                          {appearance.accent ? <AccentBar /> : null}
                          <span className="flex min-w-0 items-center gap-2 text-size-label font-bold">
                            <span className="truncate">{visitName(visit)}</span>
                            {visit.contact?.isDemo ? <DemoBadge /> : null}
                          </span>
                          {details ? (
                            <span
                              className={cn(
                                'truncate text-size-caption',
                                appearance.meta,
                              )}
                            >
                              {details}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
