import {
  planVisitConfirmations,
  TIMEZONE,
  zonedLocalDayKey,
} from '@zenthor/core';

export type VisitConfirmationPreview = { confirmation: string };

export function visitConfirmationPreview({
  m5At,
  m5Enabled,
  plannedAt = new Date(),
  startsAt,
}: {
  m5At: `${number}${number}:${number}${number}`;
  m5Enabled: boolean;
  plannedAt?: Date;
  startsAt: Date;
}): VisitConfirmationPreview {
  const plan = planVisitConfirmations({
    startsAt,
    plannedAt,
    m5: { enabled: m5Enabled, at: m5At },
    timeZone: TIMEZONE,
  });
  const m5Planned = plan.some(({ code }) => code === 'M5');
  const sameDay =
    zonedLocalDayKey(startsAt, TIMEZONE) ===
    zonedLocalDayKey(plannedAt, TIMEZONE);

  const confirmation = m5Planned
    ? `Confirmação às ${m5At} do dia: automática`
    : !m5Enabled
      ? `Confirmação às ${m5At}: não será enviada (automação desativada)`
      : sameDay
        ? `Confirmação das ${m5At}: não será enviada (visita no mesmo dia)`
        : `Confirmação às ${m5At} do dia: não será enviada`;

  return { confirmation };
}
