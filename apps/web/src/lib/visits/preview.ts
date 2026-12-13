import {
  planVisitConfirmations,
  TIMEZONE,
  zonedLocalDayKey,
} from '@zenthor/core';

export type VisitConfirmationPreview = {
  confirmation: string;
  reminder: string;
};

export function visitConfirmationPreview({
  m5At,
  m5Enabled,
  m6MinutesBefore,
  plannedAt = new Date(),
  sendM6,
  startsAt,
}: {
  m5At: `${number}${number}:${number}${number}`;
  m5Enabled: boolean;
  m6MinutesBefore: number;
  plannedAt?: Date;
  sendM6: boolean;
  startsAt: Date;
}): VisitConfirmationPreview {
  const plan = planVisitConfirmations({
    startsAt,
    plannedAt,
    sendM6,
    m5: { enabled: m5Enabled, at: m5At },
    m6: { minutesBefore: m6MinutesBefore },
    timeZone: TIMEZONE,
  });
  const m5Planned = plan.some(({ code }) => code === 'M5');
  const m6Planned = plan.some(({ code }) => code === 'M6');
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
  const reminder = !sendM6
    ? 'Lembrete 30 min antes: desligado'
    : m6Planned
      ? 'Lembrete 30 min antes: ligado'
      : 'Lembrete 30 min antes: não será enviado (menos de 2 h de antecedência)';

  return { confirmation, reminder };
}
