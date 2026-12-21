import type { AgentConfig, TurnResult } from '@zenthor/ai';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { SimulationEvent } from './simulation-env';

type Seller = { id: string; name: string } | null;

function visitLabel(startsAt: string): string {
  const date = new Date(startsAt);
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
  }).formatToParts(date);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${value('weekday').replace(/\.$/, '')} ${value('day')}/${value(
    'month',
  )} às ${value('hour')}:${value('minute')}`;
}

function toolError(value: unknown): string | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof value.error === 'string'
  ) {
    return value.error;
  }
  return null;
}

export function buildTestAnnotations(
  result: TurnResult,
  events: SimulationEvent[],
  config: AgentConfig,
  seller: Seller,
): string[] {
  const copy = ptBR.aiSettings.testChat.annotations;
  const annotations = result.plan
    ? result.plan.why
      ? [result.plan.why]
      : []
    : [...result.notes];

  for (const event of events) {
    if (event.kind !== 'contact') continue;
    if (event.field === 'name') {
      annotations.push(copy.savedName.replace('{value}', event.value));
    } else if (event.field === 'city') {
      let annotation = copy.savedCity.replace('{value}', event.value);
      const normalizedCity = event.value.trim().toLocaleLowerCase('pt-BR');
      const isVisitCity = config.settings.visit_cities.some(
        (city) => city.trim().toLocaleLowerCase('pt-BR') === normalizedCity,
      );
      if (!isVisitCity && result.contact.inGoiania !== true) {
        annotation += copy.outsideCitySuffix.replace(
          '{cities}',
          config.settings.visit_cities.join(' e '),
        );
      }
      annotations.push(annotation);
    } else if (event.field === 'modelInterest') {
      annotations.push(copy.modelInterest.replace('{label}', event.value));
    } else if (event.field === 'inGoiania') {
      annotations.push(
        copy.inGoiania.replace(
          '{value}',
          event.value ? copy.inGoianiaValues.yes : copy.inGoianiaValues.no,
        ),
      );
    } else if (event.field === 'purchaseType') {
      annotations.push(
        copy.purchaseType.replace(
          '{value}',
          copy.purchaseTypeLabels[event.value],
        ),
      );
    } else if (event.field === 'paymentInterest') {
      annotations.push(
        copy.paymentInterest.replace(
          '{value}',
          event.value
            .map((value) => copy.paymentInterestLabels[value])
            .join(', '),
        ),
      );
    } else if (event.field === 'colorInterest') {
      annotations.push(copy.colorInterest.replace('{value}', event.value));
    } else if (event.field === 'usage') {
      annotations.push(
        copy.usage.replace('{value}', copy.usageLabels[event.value]),
      );
    } else if (event.field === 'dailyDistanceKm') {
      annotations.push(
        copy.dailyDistanceKm.replace('{value}', String(event.value)),
      );
    }
  }

  const hasLineup = events.some((event) => event.kind === 'lineup');
  for (const event of events) {
    if (event.kind !== 'photos' || hasLineup) continue;
    annotations.push(
      copy.photos
        .replace('{label}', event.label)
        .replace('{color}', event.color ? ` · ${event.color}` : '')
        .replace('{sent}', String(event.sent)),
    );
  }

  for (const event of events) {
    if (event.kind !== 'lineup') continue;
    annotations.push(copy.lineup.replace('{sent}', String(event.sent)));
  }

  for (const event of events) {
    if (event.kind !== 'visit') continue;
    annotations.push(copy.visit.replace('{when}', visitLabel(event.startsAt)));
  }

  for (const call of result.toolCalls) {
    const error = toolError(call.result);
    if (!error || !Object.hasOwn(copy.errors, error)) continue;
    if (
      call.name === 'schedule_visit' &&
      Object.hasOwn(copy.visitCityErrors, error)
    ) {
      annotations.push(
        copy.visitCityErrors[error as keyof typeof copy.visitCityErrors],
      );
      continue;
    }
    annotations.push(
      copy.toolError
        .replace('{name}', call.name)
        .replace('{error}', copy.errors[error as keyof typeof copy.errors]),
    );
  }

  for (const dropped of result.dropped) {
    if (!Object.hasOwn(copy.droppedReasons, dropped.reason)) continue;
    annotations.push(
      copy.dropped.replace(
        '{reason}',
        copy.droppedReasons[dropped.reason as keyof typeof copy.droppedReasons],
      ),
    );
  }

  if (result.handoff) {
    const reason =
      result.handoff.source === 'visit_scheduled'
        ? copy.handoffReasons.visit_scheduled
        : copy.handoffReasons[result.handoff.reason];
    annotations.push(
      copy.handoff
        .replace('{seller}', seller?.name ?? copy.emptySeller)
        .replace('{reason}', reason),
    );
  }

  return annotations;
}
