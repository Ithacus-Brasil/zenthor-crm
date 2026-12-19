import {
  AGENDA_SKELETON_DAYS,
  AGENDA_SKELETON_HOURS,
  agendaTimeGridColumns,
} from '@/components/agenda/agenda-layout';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const days = Array.from({ length: AGENDA_SKELETON_DAYS }, (_, index) => index);
const hours = Array.from(
  { length: AGENDA_SKELETON_HOURS },
  (_, index) => index,
);

export default function AgendaLoading() {
  return (
    <section
      aria-label="Carregando agenda"
      className="flex h-full min-h-0 flex-col gap-4"
      role="status"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-24" />
          <div className="flex gap-1.5">
            <Skeleton className="size-8" />
            <Skeleton className="size-8" />
          </div>
          <Skeleton className="h-5 w-52" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-36" />
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-10 w-30" />
        </div>
      </header>
      <div className="flex h-4 items-center gap-4">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-card border border-fio bg-branco">
        <div
          className="grid h-full min-w-agenda-week grid-rows-agenda"
          style={{ gridTemplateColumns: agendaTimeGridColumns(days.length) }}
        >
          <div className="h-11 border-b border-r border-fio" />
          {days.map((day) => (
            <div
              className={cn(
                'flex h-11 items-center border-b border-fio px-3',
                day < days.length - 1 && 'border-r',
              )}
              key={day}
            >
              <Skeleton className="h-3.5 w-14" />
            </div>
          ))}
          <div className="grid grid-rows-10 border-r border-fio">
            {hours.map((hour) => (
              <div className="px-3 pt-1.5" key={hour}>
                <Skeleton className="h-3 w-6" />
              </div>
            ))}
          </div>
          {days.map((day) => (
            <div
              className={cn(
                'grid grid-rows-10 border-fio',
                day < days.length - 1 && 'border-r',
              )}
              key={day}
            >
              {hours.map((hour) => (
                <div
                  className={cn(hour > 0 && 'border-t border-fio')}
                  key={hour}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
