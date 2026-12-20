import { describe, expect, it } from 'vitest';
import { zonedLocalTimeToDate } from '@zenthor/core';
import { visitConfirmationPreview } from './preview';

const options = {
  m5At: '08:00' as const,
  m5Enabled: true,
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
        startsAt: zonedLocalTimeToDate(
          '2026-12-14',
          '10:00',
          'America/Sao_Paulo',
        ),
      }),
    ).toEqual({
      confirmation:
        'Confirmação das 08:00: não será enviada (visita no mesmo dia)',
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
        startsAt: zonedLocalTimeToDate(
          '2026-12-15',
          '10:00',
          'America/Sao_Paulo',
        ),
      }),
    ).toEqual({
      confirmation: 'Confirmação às 08:00 do dia: automática',
    });
  });
});
