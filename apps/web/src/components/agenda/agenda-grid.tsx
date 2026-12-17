'use client';

import { formatPhoneBR, TIMEZONE, zonedLocalDayKey } from '@zenthor/core';
import { openingWindow } from '@zenthor/core';
import { CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DemoBadge } from '@/components/ui/demo-badge';
import {
  agendaMinuteOfDay,
  buildMonthDays,
  buildWeekDays,
  formatAgendaDayHeader,
  formatAgendaTime,
  generateVisitSlots,
  layoutVisitOverlaps,
  monthColumnWidths,
  timeGridBounds,
  timeGridSizing,
  visitAppearance,
} from '@/lib/agenda/calendar';
import type {
  AgendaDay,
  AgendaHoliday,
  AgendaView,
} from '@/lib/agenda/calendar';
import type { AgendaPageData, AgendaVisit } from '@/lib/agenda/page-data';
import { cn } from '@/lib/utils';

type AgendaGridProps = {
  availableHeight: number;
  data: AgendaPageData;
  onJumpToDay: (date: string) => void;
  onOpenVisit: (visit: AgendaVisit) => void;
  onSchedule: (date: string, time?: string) => void;
};

function holidayFor(date: string, holidays: AgendaHoliday[]) {
  return holidays.find((holiday) => holiday.date === date) ?? null;
}

function dayFor(
  date: string,
  hours: AgendaPageData['hours'],
  holidays: AgendaHoliday[],
): AgendaDay {
  const holiday = holidayFor(date, holidays);
  return {
    date,
    holidayLabel: holiday?.label ?? null,
    window: openingWindow(date, hours, holidays),
  };
}

function visitName(visit: AgendaVisit) {
  return (
    visit.contact?.name ??
    (visit.contact?.phone ? formatPhoneBR(visit.contact.phone) : 'Contato')
  );
}

function appearanceClass(visit: AgendaVisit) {
  switch (visitAppearance(visit.status, visit.confirmed_at)) {
    case 'confirmed':
      return 'border-transparent bg-marinho text-branco';
    case 'awaiting':
      return 'border-transparent bg-faixa text-marinho';
    case 'attended':
      return 'border-transparent border-l-indicator border-l-verde bg-verde/12 text-marinho';
    case 'no-show':
      return 'border-transparent bg-alerta/8 text-alerta';
    default:
      return '';
  }
}

function HourLabels({
  endHour,
  pixelsPerHour,
  startHour,
}: {
  endHour: number;
  pixelsPerHour: number;
  startHour: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="relative border-r border-fio bg-branco text-meta text-texto2"
      style={{ height: (endHour - startHour) * pixelsPerHour }}
    >
      {Array.from({ length: endHour - startHour }, (_, index) => (
        <span
          className="absolute left-2"
          key={index}
          style={{ top: index * pixelsPerHour + 5 }}
        >
          {startHour + index}h
        </span>
      ))}
    </div>
  );
}

function GridDayColumn({
  data,
  day,
  endHour,
  onOpenVisit,
  onSchedule,
  pixelsPerHour,
  startHour,
  visits,
  view,
}: {
  data: AgendaPageData;
  day: AgendaDay;
  endHour: number;
  onOpenVisit: (visit: AgendaVisit) => void;
  onSchedule: (date: string, time?: string) => void;
  pixelsPerHour: number;
  startHour: number;
  visits: AgendaVisit[];
  view: AgendaView;
}) {
  const gridStart = startHour * 60;
  const gridEnd = endHour * 60;
  const height = (endHour - startHour) * pixelsPerHour;
  const closedRanges: { top: number; height: number; label: string }[] = [];

  if (day.holidayLabel) {
    closedRanges.push({
      top: 0,
      height,
      label: `Fechado · ${day.holidayLabel}`,
    });
  } else if (!day.window) {
    closedRanges.push({ top: 0, height, label: 'Loja fechada' });
  } else {
    const openAt = agendaMinuteOfDay(day.window.opensAt);
    const closeAt = agendaMinuteOfDay(day.window.closesAt);
    const beforeOpenEnd = Math.min(openAt, gridEnd);
    if (beforeOpenEnd > gridStart) {
      closedRanges.push({
        top: 0,
        height: ((beforeOpenEnd - gridStart) / 60) * pixelsPerHour,
        label: 'Loja fechada',
      });
    }
    const afterCloseStart = Math.max(closeAt, gridStart);
    if (afterCloseStart < gridEnd) {
      closedRanges.push({
        top: ((afterCloseStart - gridStart) / 60) * pixelsPerHour,
        height: ((gridEnd - afterCloseStart) / 60) * pixelsPerHour,
        label: 'Loja fechada',
      });
    }
  }

  const layout = layoutVisitOverlaps(
    visits.map((visit) => ({
      id: visit.id,
      startsAt: visit.starts_at,
      durationMin: visit.duration_min,
    })),
  );
  const visitsById = new Map(visits.map((visit) => [visit.id, visit]));
  const slotOptions = day.window
    ? generateVisitSlots({
        day: day.date,
        durationMin: 60,
        hours: data.hours,
        holidays: data.holidays,
      })
    : [];

  return (
    <div
      className="relative min-w-0 overflow-hidden border-r border-fio bg-branco"
      data-agenda-day={day.date}
      style={{ height }}
    >
      {Array.from({ length: endHour - startHour + 1 }, (_, index) => (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 border-t border-fio"
          key={index}
          style={{ top: index * pixelsPerHour }}
        />
      ))}
      {closedRanges.map((range, index) => (
        <div
          aria-label={range.label}
          className="pointer-events-none absolute inset-x-0 z-base bg-fundo/90 px-2 pt-2 text-size-caption text-texto2"
          key={`${range.label}-${index}`}
          style={{ top: range.top, height: range.height }}
        >
          {range.label}
        </div>
      ))}
      {slotOptions.map((slot) => {
        const localParts = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: TIMEZONE,
        }).formatToParts(slot.startsAt);
        const hour = Number(
          localParts.find((part) => part.type === 'hour')?.value,
        );
        const minute = Number(
          localParts.find((part) => part.type === 'minute')?.value,
        );
        const top = ((hour * 60 + minute - gridStart) / 60) * pixelsPerHour;
        return (
          <button
            aria-label={`Agendar visita ${formatAgendaTime(slot.startsAt)}`}
            className="absolute inset-x-0 z-0 bg-transparent outline-none transition-colors hover:bg-marinho/5 focus-visible:bg-marinho/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-marinho"
            key={slot.time}
            onClick={() => onSchedule(day.date, slot.time)}
            style={{ top, height: pixelsPerHour / 2 }}
            type="button"
          />
        );
      })}
      {layout.map((position) => {
        const visit = visitsById.get(position.id);
        if (!visit) return null;
        const timeParts = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: TIMEZONE,
        }).formatToParts(new Date(visit.starts_at));
        const hour = Number(
          timeParts.find((part) => part.type === 'hour')?.value,
        );
        const minute = Number(
          timeParts.find((part) => part.type === 'minute')?.value,
        );
        const top = ((hour * 60 + minute - gridStart) / 60) * pixelsPerHour;
        const left = (position.columnIndex / position.columnCount) * 100;
        const width = 100 / position.columnCount;

        return (
          <button
            aria-label={`${visitName(visit)}, ${formatAgendaTime(visit.starts_at)}`}
            className={cn(
              'absolute z-10 flex min-w-0 flex-col overflow-hidden rounded-control border p-1.5 text-left leading-tight shadow-sm transition-shadow hover:shadow-floating focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho',
              appearanceClass(visit),
            )}
            key={visit.id}
            onClick={() => onOpenVisit(visit)}
            style={{
              top,
              height: (visit.duration_min / 60) * pixelsPerHour,
              left: `calc(${left}% + 3px)`,
              width: `calc(${width}% - 6px)`,
            }}
            type="button"
          >
            <span className="flex min-w-0 items-center gap-2 text-size-label font-bold">
              <span className="truncate">{visitName(visit)}</span>
              {visit.contact?.isDemo ? <DemoBadge /> : null}
            </span>
            <span className="truncate text-size-caption">
              {formatAgendaTime(visit.starts_at)}
              {visit.productModel ? ` · ${visit.productModel}` : ''}
              {visit.sellerName ? ` · ${visit.sellerName}` : ''}
            </span>
            {view === 'day' && visit.contact?.phone ? (
              <span className="truncate text-size-caption">
                {formatPhoneBR(visit.contact.phone)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function TimeGrid({
  availableHeight,
  data,
  days,
  onOpenVisit,
  onSchedule,
  view,
  visits,
}: {
  availableHeight: number;
  data: AgendaPageData;
  days: AgendaDay[];
  onOpenVisit: (visit: AgendaVisit) => void;
  onSchedule: (date: string, time?: string) => void;
  view: AgendaView;
  visits: AgendaVisit[];
}) {
  const { endHour, startHour } = timeGridBounds(days, visits);
  const { height, pixelsPerHour } = timeGridSizing(
    availableHeight,
    endHour - startHour,
  );
  const columns = `56px repeat(${days.length}, minmax(132px, 1fr))`;

  return (
    <div
      className="overflow-x-auto rounded-card border border-fio bg-branco"
      data-agenda-grid
      data-layout-scroll
      style={{ height }}
    >
      <div
        className="grid min-w-agenda-week"
        style={{ gridTemplateColumns: columns }}
      >
        <div className="h-11 border-b border-fio" />
        {days.map((day) => {
          const isToday = zonedLocalDayKey(new Date(), TIMEZONE) === day.date;
          return (
            <div
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'flex h-11 items-center border-b border-r border-fio px-3 text-size-label font-bold',
                'text-marinho',
                day.holidayLabel && 'bg-fundo',
              )}
              key={day.date}
            >
              {isToday ? (
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-verde"
                />
              ) : null}
              {formatAgendaDayHeader(day.date)}
            </div>
          );
        })}
        <HourLabels
          endHour={endHour}
          pixelsPerHour={pixelsPerHour}
          startHour={startHour}
        />
        {days.map((day) => (
          <GridDayColumn
            data={data}
            day={day}
            endHour={endHour}
            key={day.date}
            onOpenVisit={onOpenVisit}
            onSchedule={onSchedule}
            pixelsPerHour={pixelsPerHour}
            startHour={startHour}
            view={view}
            visits={visits.filter(
              (visit) =>
                zonedLocalDayKey(new Date(visit.starts_at), TIMEZONE) ===
                day.date,
            )}
          />
        ))}
      </div>
    </div>
  );
}

function MonthGrid({
  data,
  onJumpToDay,
  onOpenVisit,
  onSchedule,
  visits,
}: {
  data: AgendaPageData;
  onJumpToDay: (date: string) => void;
  onOpenVisit: (visit: AgendaVisit) => void;
  onSchedule: (date: string, time?: string) => void;
  visits: AgendaVisit[];
}) {
  const days = buildMonthDays(data.state.date).map((day) => ({
    ...day,
    ...dayFor(day.date, data.hours, data.holidays),
  }));
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, index + 5));
    return new Intl.DateTimeFormat('pt-BR', {
      weekday: 'short',
      timeZone: 'UTC',
    })
      .format(date)
      .replace('.', '')
      .replace(/^./, (value) => value.toLocaleUpperCase('pt-BR'));
  });
  const columns = monthColumnWidths(data.hours);

  return (
    <div
      className="overflow-auto rounded-card border border-fio bg-branco"
      data-layout-scroll
    >
      <div
        className="grid min-w-agenda-day"
        style={{ gridTemplateColumns: columns.join(' ') }}
      >
        {weekdayLabels.map((label, index) => (
          <div
            className={cn(
              'border-b border-r border-fio px-2 py-3 text-size-caption font-semibold text-texto2',
              columns[index] === '36px' && 'px-1 text-center',
            )}
            key={`${label}-${index}`}
          >
            {label}
          </div>
        ))}
        {days.map((day) => {
          const dayVisits = visits
            .filter(
              (visit) =>
                zonedLocalDayKey(new Date(visit.starts_at), TIMEZONE) ===
                day.date,
            )
            .sort(
              (left, right) =>
                new Date(left.starts_at).getTime() -
                new Date(right.starts_at).getTime(),
            );
          return (
            <div
              className={cn(
                'group min-h-agenda-day-cell-height border-b border-r border-fio p-2',
                !day.window && 'bg-fundo',
                !day.inMonth && 'opacity-55',
              )}
              key={day.date}
            >
              <button
                aria-label={`Abrir dia ${formatAgendaDayHeader(day.date)}`}
                className="mb-1 rounded px-1 text-size-caption font-semibold text-marinho hover:bg-faixa focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho"
                onClick={() => onJumpToDay(day.date)}
                type="button"
              >
                {Number(day.date.slice(-2))}
              </button>
              {day.holidayLabel ? (
                <p className="mb-1 truncate text-meta text-texto2">
                  Fechado · {day.holidayLabel}
                </p>
              ) : null}
              {dayVisits.slice(0, 3).map((visit) => (
                <button
                  aria-label={`${visitName(visit)}, ${formatAgendaTime(visit.starts_at)}`}
                  className={cn(
                    'mb-1 flex w-full min-w-0 items-center gap-1 rounded-control px-1.5 py-1 text-left text-size-caption font-medium',
                    appearanceClass(visit),
                  )}
                  key={visit.id}
                  onClick={() => onOpenVisit(visit)}
                  type="button"
                >
                  <span className="shrink-0">
                    {formatAgendaTime(visit.starts_at)}
                  </span>
                  <span className="truncate">{visitName(visit)}</span>
                </button>
              ))}
              {dayVisits.length > 3 ? (
                <button
                  className="text-size-caption font-medium text-marinho hover:underline"
                  onClick={() => onJumpToDay(day.date)}
                  type="button"
                >
                  +{dayVisits.length - 3}
                </button>
              ) : null}
              {day.window && dayVisits.length === 0 ? (
                <Button
                  aria-label={`Agendar visita em ${formatAgendaDayHeader(day.date)}`}
                  className="mt-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                  onClick={() => onSchedule(day.date)}
                  iconOnly={CalendarPlus}
                  size="sm"
                  type="button"
                  variant="ghost"
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AgendaGrid({
  availableHeight,
  data,
  onJumpToDay,
  onOpenVisit,
  onSchedule,
}: AgendaGridProps) {
  const days =
    data.state.view === 'week'
      ? buildWeekDays(data.state.date, data.hours, data.holidays)
      : [dayFor(data.state.date, data.hours, data.holidays)];

  if (data.state.view === 'month') {
    return (
      <MonthGrid
        data={data}
        onJumpToDay={onJumpToDay}
        onOpenVisit={onOpenVisit}
        onSchedule={onSchedule}
        visits={data.visits}
      />
    );
  }

  return (
    <TimeGrid
      data={data}
      days={days}
      availableHeight={availableHeight}
      onOpenVisit={onOpenVisit}
      onSchedule={onSchedule}
      view={data.state.view}
      visits={data.visits}
    />
  );
}
