import { describe, expect, it } from 'vitest';
import { zonedLocalTimeToDate } from '@zenthor/core';
import { visitConfirmationPreview } from './preview';

const options = {
  m5At: '08:00' as const,
  m5Enabled: true,
  m6MinutesBefore: 30,
};

describe('visit confirmation preview', () => {
  it('explains that M5 is skipped for a same-day visit', () => {
    const plannedAt = zonedLocalTimeToDate(
      '2026-12-14',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(
      visitConfirmationPreview({
        ...options,
        plannedAt,
        sendM6: true,
        startsAt: zonedLocalTimeToDate(
          '2026-12-14',
          '10:00',
          'America/Sao_Paulo',
        ),
      }),
    ).toEqual({
      confirmation:
        'Confirmação das 08:00: não será enviada (visita no mesmo dia)',
      reminder:
        'Lembrete 30 min antes: não será enviado (menos de 2 h de antecedência)',
    });
  });

  it('previews an automatic M5 for a next-day visit', () => {
    const plannedAt = zonedLocalTimeToDate(
      '2026-12-14',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(
      visitConfirmationPreview({
        ...options,
        plannedAt,
        sendM6: true,
        startsAt: zonedLocalTimeToDate(
          '2026-12-15',
          '10:00',
          'America/Sao_Paulo',
        ),
      }),
    ).toEqual({
      confirmation: 'Confirmação às 08:00 do dia: automática',
      reminder: 'Lembrete 30 min antes: ligado',
    });
  });

  it('omits M6 when less than two hours remain', () => {
    const plannedAt = zonedLocalTimeToDate(
      '2026-12-14',
      '09:00',
      'America/Sao_Paulo',
    );
    expect(
      visitConfirmationPreview({
        ...options,
        plannedAt,
        sendM6: true,
        startsAt: zonedLocalTimeToDate(
          '2026-12-14',
          '10:30',
          'America/Sao_Paulo',
        ),
      }).reminder,
    ).toBe(
      'Lembrete 30 min antes: não será enviado (menos de 2 h de antecedência)',
    );
  });
});
