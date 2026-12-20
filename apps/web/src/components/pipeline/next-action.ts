import { TIMEZONE } from '@zenthor/core';
import { formatAgendaTime } from '@/lib/agenda/calendar';
import { saoPauloDate } from '@/lib/pipeline/board';
import type { PipelineCardData } from '@/lib/pipeline/page-data';
import { ptBR } from '@/lib/i18n/pt-BR';

type CardNextAction = NonNullable<PipelineCardData['nextAction']>;

export type CardNextActionView = {
  label: string;
  tone: 'default' | 'alert';
};

function dayDifference(fromDay: string, toDay: string) {
  return Math.round(
    (Date.parse(`${toDay}T00:00:00.000Z`) -
      Date.parse(`${fromDay}T00:00:00.000Z`)) /
      86_400_000,
  );
}

function weekdayAndDate(value: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: TIMEZONE,
  }).formatToParts(new Date(value));
  const weekday =
    parts
      .find(({ type }) => type === 'weekday')
      ?.value.replace(/\.$/, '')
      .toLocaleLowerCase('pt-BR') ?? '';
  const day = parts.find(({ type }) => type === 'day')?.value ?? '';
  const month = parts.find(({ type }) => type === 'month')?.value ?? '';
  return `${weekday}, ${day}/${month}`;
}

export function relativeDayLabel(value: string, now = new Date()) {
  const difference = dayDifference(saoPauloDate(now), saoPauloDate(value));
  if (difference === 0) return ptBR.pipeline.nextAction.today;
  if (difference === 1) return ptBR.pipeline.nextAction.tomorrow;
  return weekdayAndDate(value);
}

export function cardNextActionView(
  nextAction: CardNextAction,
  now = new Date(),
): CardNextActionView {
  if (nextAction.kind === 'visit') {
    return {
      label: `${ptBR.pipeline.nextAction.visit} ${relativeDayLabel(
        nextAction.at,
        now,
      )}, ${formatAgendaTime(nextAction.at)}`,
      tone: 'default',
    };
  }

  if (nextAction.overdue) {
    return {
      label: `${nextAction.title} · ${ptBR.pipeline.nextAction.overdue}`,
      tone: 'alert',
    };
  }

  return {
    label: `${nextAction.title} · ${relativeDayLabel(nextAction.at, now)}`,
    tone: 'default',
  };
}
