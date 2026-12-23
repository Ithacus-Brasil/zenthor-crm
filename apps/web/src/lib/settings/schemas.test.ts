import { describe, expect, it } from 'vitest';
import {
  activeStatusSchema,
  autoLostDaysSchema,
  createUserSchema,
  holidaySchema,
  lostReasonSchema,
  openingHoursSchema,
  pipelinePhaseSchema,
  pipelineStageNameSchema,
  sourceDetailSchema,
  sourceTypeSchema,
  storeInfoSchema,
  tagSchema,
} from './schemas';

const validHours = Array.from({ length: 7 }, (_, weekday) => ({
  weekday,
  closed: weekday === 0,
  opens_at: weekday === 0 ? '' : '08:00',
  closes_at: weekday === 0 ? '' : weekday === 6 ? '12:00' : '18:00',
}));

describe('settings schemas', () => {
  it('trims store names and converts empty optional fields to null', () => {
    expect(
      storeInfoSchema.parse({
        store_name: ' Zenthor EV ',
        legal_name: '',
        address: '  ',
        map_link: '',
        phone: undefined,
      }),
    ).toEqual({
      store_name: 'Zenthor EV',
      legal_name: null,
      address: null,
      map_link: null,
      phone: null,
    });
  });

  it('accepts HTTP and HTTPS map links only', () => {
    expect(
      storeInfoSchema.safeParse({
        store_name: 'Zenthor EV',
        map_link: 'https://maps.example.test/store',
      }).success,
    ).toBe(true);
    expect(
      storeInfoSchema.safeParse({
        store_name: 'Zenthor EV',
        map_link: 'http://maps.example.test/store',
      }).success,
    ).toBe(true);
    expect(
      storeInfoSchema.safeParse({
        store_name: 'Zenthor EV',
        map_link: 'ftp://maps.example.test/store',
      }).success,
    ).toBe(false);
  });

  it('requires a non-empty trimmed store name', () => {
    const result = storeInfoSchema.safeParse({ store_name: '  ' });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/loja/i);
    }
  });

  it('accepts seven weekday rows with closed days and valid times', () => {
    const result = openingHoursSchema.parse(validHours);

    expect(result).toHaveLength(7);
    expect(result[0]?.closed).toBe(true);
    expect(result[6]?.closes_at).toBe('12:00');
  });

  it('rejects missing days and duplicate weekdays', () => {
    expect(openingHoursSchema.safeParse(validHours.slice(0, 6)).success).toBe(
      false,
    );
    expect(
      openingHoursSchema.safeParse([
        ...validHours.slice(0, 6),
        { ...validHours[6], weekday: 5 },
      ]).success,
    ).toBe(false);
  });

  it('requires valid, increasing times on open days', () => {
    const missingTimes = validHours.map((hour) =>
      hour.weekday === 2 ? { ...hour, opens_at: '', closes_at: '' } : hour,
    );
    const invalidFormat = validHours.map((hour) =>
      hour.weekday === 2 ? { ...hour, opens_at: '8:00' } : hour,
    );
    const invalidOrder = validHours.map((hour) =>
      hour.weekday === 2
        ? { ...hour, opens_at: '18:00', closes_at: '08:00' }
        : hour,
    );

    expect(openingHoursSchema.safeParse(missingTimes).success).toBe(false);
    expect(openingHoursSchema.safeParse(invalidFormat).success).toBe(false);
    expect(openingHoursSchema.safeParse(invalidOrder).success).toBe(false);
  });

  it('validates holiday dates and trims labels', () => {
    expect(
      holidaySchema.parse({ date: '2030-01-01', label: ' Ano Novo ' }),
    ).toEqual({ date: '2030-01-01', label: 'Ano Novo' });
    expect(
      holidaySchema.safeParse({ date: '2030-02-30', label: 'Feriado' }).success,
    ).toBe(false);
    expect(
      holidaySchema.safeParse({ date: '2030-01-01', label: '  ' }).success,
    ).toBe(false);
  });

  it('validates new user fields and non-empty role keys', () => {
    expect(
      createUserSchema.safeParse({
        email: 'ana@example.test',
        full_name: 'Ana Admin',
        role: 'admin',
      }).success,
    ).toBe(true);
    expect(
      createUserSchema.safeParse({
        email: 'ana@example.test',
        full_name: 'Ana Custom',
        role: 'custom_profile',
      }).success,
    ).toBe(true);
    expect(
      createUserSchema.safeParse({
        email: 'ana@example.test',
        full_name: 'Ana Admin',
        role: '   ',
      }).success,
    ).toBe(false);
  });

  it('validates pipeline phases and trims stage names', () => {
    expect(pipelinePhaseSchema.parse('presales')).toBe('presales');
    expect(pipelinePhaseSchema.safeParse('other').success).toBe(false);
    expect(pipelineStageNameSchema.parse({ name: ' Novo lead ' })).toEqual({
      name: 'Novo lead',
    });
    expect(pipelineStageNameSchema.safeParse({ name: '  ' }).success).toBe(
      false,
    );
  });

  it('limits automatic loss settings to one through ninety days', () => {
    expect(autoLostDaysSchema.parse({ auto_lost_days: '1' })).toEqual({
      auto_lost_days: 1,
    });
    expect(autoLostDaysSchema.parse({ auto_lost_days: '90' })).toEqual({
      auto_lost_days: 90,
    });
    expect(autoLostDaysSchema.safeParse({ auto_lost_days: '0' }).success).toBe(
      false,
    );
    expect(autoLostDaysSchema.safeParse({ auto_lost_days: '91' }).success).toBe(
      false,
    );
  });

  it('treats an empty lost-reason recovery delay as no recovery', () => {
    expect(
      lostReasonSchema.parse({
        label: ' Comprou em outro lugar ',
        recovery_delay_days: '',
      }),
    ).toEqual({
      label: 'Comprou em outro lugar',
      recovery_delay_days: null,
    });
    expect(
      lostReasonSchema.safeParse({
        label: 'Preço',
        recovery_delay_days: '0',
      }).success,
    ).toBe(false);
    expect(
      lostReasonSchema.safeParse({
        label: 'Preço',
        recovery_delay_days: '366',
      }).success,
    ).toBe(false);
    expect(
      lostReasonSchema.parse({
        label: 'Outro',
        recovery_delay_days: '365',
      }).recovery_delay_days,
    ).toBe(365);
  });

  it('validates tag names and six-digit hex colors', () => {
    expect(
      tagSchema.parse({ name: ' Lead quente ', color: '#Aa11fF' }),
    ).toEqual({ name: 'Lead quente', color: '#Aa11fF' });
    expect(
      tagSchema.safeParse({ name: 'Lead quente', color: 'red' }).success,
    ).toBe(false);
  });

  it('validates active status and source type inputs', () => {
    expect(activeStatusSchema.parse({ active: 'true' })).toEqual({
      active: true,
    });
    expect(activeStatusSchema.parse({})).toEqual({ active: false });
    expect(activeStatusSchema.safeParse({ active: 'yes' }).success).toBe(false);
    expect(sourceTypeSchema.parse('seeds')).toBe('seeds');
    expect(sourceTypeSchema.safeParse('other').success).toBe(false);
    expect(sourceDetailSchema.parse({ label: ' Site ' })).toEqual({
      label: 'Site',
    });
    expect(sourceDetailSchema.safeParse({ label: '  ' }).success).toBe(false);
  });
});
