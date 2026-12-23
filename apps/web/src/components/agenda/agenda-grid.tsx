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
  VisitAppearance,
} from '@/lib/agenda/calendar';
import type { AgendaPageData, AgendaVisit } from '@/lib/agenda/page-data';
import { cn } from '@/lib/utils';
import { agendaTimeGridColumns } from './agenda-layout';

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

export function visitName(visit: AgendaVisit) {
  return (
    visit.contact?.name ??
    (visit.contact?.phone ? formatPhoneBR(visit.contact.phone) : 'Contato')
  );
}

// Status colours from the Agenda spec: Confirmada = marinho, Aguardando
// confirmação = faixa, Compareceu = green tint with a green accent bar (never
// green text), Não veio = alerta text on its own 8% tint.
type AppearanceStyle = {
  accent?: boolean;
  hover: string;
  meta: string;
  surface: string;
};

const appearanceStyles: Record<VisitAppearance, AppearanceStyle> = {
  confirmed: {
    hover: 'group-hover:bg-marinho-hover',
    meta: 'text-faixa',
    surface: 'bg-marinho text-branco',
  },
  awaiting: {
    hover: 'group-hover:bg-fio',
    meta: 'text-texto2',
    surface: 'bg-faixa text-marinho',
  },
  attended: {
    accent: true,
    hover: 'group-hover:bg-verde/20',
    meta: 'text-texto2',
    surface: 'bg-verde/12 pl-3 text-marinho',
  },
  'no-show': {
    hover: 'group-hover:bg-alerta/12',
    meta: 'text-alerta',
    surface: 'bg-alerta/8 text-alerta',
  },
};

const fallbackAppearance: AppearanceStyle = {
  hover: 'group-hover:bg-fundo-active',
  meta: 'text-texto2',
  surface: 'border border-fio bg-branco text-marinho',
};

export function appearanceFor(visit: AgendaVisit) {
  const appearance = visitAppearance(visit.status, visit.confirmed_at);
  return appearance ? appearanceStyles[appearance] : fallbackAppearance;
}

/** Small green bar on the left edge of "Compareceu" visits. */
export function AccentBar() {
  return (
    <span
      aria-hidden="true"
      className="absolute inset-y-0 left-0 w-indicator bg-verde"
    />
  );
}

// Below this block height the name and time share a single line.
const COMPACT_VISIT_HEIGHT = 44;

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
      className="relative border-r border-fio bg-branco text-meta"
      style={{ height: (endHour - startHour) * pixelsPerHour }}
    >
      {Array.from({ length: endHour - startHour }, (_, index) => (
        <span
          className="absolute left-3"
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
  isLast,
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
  isLast: boolean;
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
      className={cn(
        'relative min-w-0 overflow-hidden bg-branco',
        !isLast && 'border-r border-fio',
      )}
      data-agenda-day={day.date}
      style={{ height }}
    >
      {/* The first hour line would double the header's bottom border. */}
      {Array.from({ length: endHour - startHour - 1 }, (_, index) => (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 border-t border-fio"
          key={index}
          style={{ top: (index + 1) * pixelsPerHour }}
        />
      ))}
      {closedRanges.map((range, index) => (
        <div
          aria-label={range.label}
          className="pointer-events-none absolute inset-x-0 z-base bg-fundo px-3 pt-2.5 text-meta"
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
        const blockHeight = (visit.duration_min / 60) * pixelsPerHour;
        const compact = blockHeight < COMPACT_VISIT_HEIGHT;
        const appearance = appearanceFor(visit);
        const time = formatAgendaTime(visit.starts_at);
        const details = [time, visit.productModel, visit.sellerName]
          .filter(Boolean)
          .join(' · ');

        return (
          <button
            aria-label={`${visitName(visit)}, ${time}`}
            className="group absolute z-10 min-w-0 text-left outline-none"
            key={visit.id}
            onClick={() => onOpenVisit(visit)}
            style={{
              top,
              height: blockHeight,
              left: `${left}%`,
              width: `${width}%`,
            }}
            type="button"
          >
            <span
              className={cn(
                'absolute inset-x-1.5 inset-y-compact flex min-w-0 overflow-hidden rounded-tag px-2 transition-button group-focus-visible:shadow-focus',
                compact ? 'items-center gap-1.5' : 'flex-col py-1.5',
                appearance.surface,
                appearance.hover,
              )}
            >
              {appearance.accent ? <AccentBar /> : null}
              <span className="flex min-w-0 items-center gap-2 text-size-label font-bold">
                <span className="truncate">{visitName(visit)}</span>
                {visit.contact?.isDemo && !compact ? <DemoBadge /> : null}
              </span>
              <span
                className={cn(
                  'truncate text-size-caption',
                  compact && 'shrink-0',
                  appearance.meta,
                )}
              >
                {compact ? time : details}
              </span>
              {view === 'day' && !compact && visit.contact?.phone ? (
                <span
                  className={cn('truncate text-size-caption', appearance.meta)}
                >
                  {formatPhoneBR(visit.contact.phone)}
                </span>
              ) : null}
            </span>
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
  // The card wraps the hour rows exactly, so no blank strip is left under
  // the last hour when the available height is not a whole number of rows.
  const { pixelsPerHour } = timeGridSizing(
    availableHeight,
    endHour - startHour,
  );
  const today = zonedLocalDayKey(new Date(), TIMEZONE);

  return (
    <div
      className="overflow-x-auto rounded-card border border-fio bg-branco"
      data-agenda-grid
      data-layout-scroll
    >
      <div
        className="grid min-w-agenda-week"
        style={{ gridTemplateColumns: agendaTimeGridColumns(days.length) }}
      >
        <div className="h-11 border-b border-r border-fio" />
        {days.map((day, index) => {
          const isToday = today === day.date;
          return (
            <div
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'flex h-11 min-w-0 items-center gap-2 border-b border-fio px-3 text-size-label font-bold text-marinho',
                index < days.length - 1 && 'border-r',
                day.holidayLabel && 'bg-fundo',
              )}
              key={day.date}
            >
              <span className="truncate">
                {formatAgendaDayHeader(day.date)}
              </span>
              {isToday ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-meta">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-verde"
                  />
                  Hoje
                </span>
              ) : null}
            </div>
          );
        })}
        <HourLabels
          endHour={endHour}
          pixelsPerHour={pixelsPerHour}
          startHour={startHour}
        />
        {days.map((day, index) => (
          <GridDayColumn
            data={data}
            day={day}
            endHour={endHour}
            isLast={index === days.length - 1}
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
  const today = zonedLocalDayKey(new Date(), TIMEZONE);
  const lastRowStart = days.length - 7;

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
              'flex h-11 items-center border-b border-fio px-3 text-size-label font-bold text-marinho',
              index < 6 && 'border-r',
              columns[index] === '36px' && 'justify-center px-1 text-meta',
            )}
            key={`${label}-${index}`}
          >
            {label}
          </div>
        ))}
        {days.map((day, index) => {
          const isToday = today === day.date;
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
              aria-current={isToday ? 'date' : undefined}
              className={cn(
                'group min-h-agenda-day-cell-height border-fio p-2',
                index % 7 < 6 && 'border-r',
                index < lastRowStart && 'border-b',
                !day.window && 'bg-fundo',
                !day.inMonth && 'opacity-55',
              )}
              key={day.date}
            >
              <span className="mb-1 flex items-center gap-1.5">
                <button
                  aria-label={`Abrir dia ${formatAgendaDayHeader(day.date)}`}
                  className="rounded-tag px-1 text-size-label font-semibold text-marinho hover:bg-faixa focus-visible:outline-none focus-visible:shadow-focus"
                  onClick={() => onJumpToDay(day.date)}
                  type="button"
                >
                  {Number(day.date.slice(-2))}
                </button>
                {isToday ? (
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-verde"
                  />
                ) : null}
              </span>
              {day.holidayLabel ? (
                <p className="mb-1 truncate text-meta">
                  Fechado · {day.holidayLabel}
                </p>
              ) : null}
              {dayVisits.slice(0, 3).map((visit) => {
                const appearance = appearanceFor(visit);
                return (
                  <button
                    aria-label={`${visitName(visit)}, ${formatAgendaTime(visit.starts_at)}`}
                    className={cn(
                      'relative mb-1 flex w-full min-w-0 items-center gap-1 overflow-hidden rounded-tag px-1.5 py-1 text-left text-size-caption font-medium focus-visible:outline-none focus-visible:shadow-focus',
                      appearance.surface,
                    )}
                    key={visit.id}
                    onClick={() => onOpenVisit(visit)}
                    type="button"
                  >
                    {appearance.accent ? <AccentBar /> : null}
                    <span className="shrink-0">
                      {formatAgendaTime(visit.starts_at)}
                    </span>
                    <span className="truncate">{visitName(visit)}</span>
                  </button>
                );
              })}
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
