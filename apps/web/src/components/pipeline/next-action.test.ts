import { describe, expect, it } from 'vitest';
import { cardNextActionView, relativeDayLabel } from './next-action';

// Monday 2026-12-14, 09:00 in São Paulo.
const now = new Date('2026-12-14T12:00:00.000Z');

describe('relativeDayLabel', () => {
  it('uses hoje and amanhã in the São Paulo calendar', () => {
    expect(relativeDayLabel('2026-12-15T02:30:00.000Z', now)).toBe('hoje');
    expect(relativeDayLabel('2026-12-15T13:00:00.000Z', now)).toBe('amanhã');
  });

  it('uses the short weekday and date for other days', () => {
    expect(relativeDayLabel('2026-12-18T13:00:00.000Z', now)).toBe(
      'sex, 18/12',
    );
  });
});

describe('cardNextActionView', () => {
  it('formats a visit with day and São Paulo time', () => {
    expect(
      cardNextActionView(
        { kind: 'visit', at: '2026-12-14T13:00:00.000Z' },
        now,
      ),
    ).toEqual({ label: 'Visita hoje, 10h', tone: 'default' });
    expect(
      cardNextActionView(
        { kind: 'visit', at: '2026-12-16T18:30:00.000Z' },
        now,
      ),
    ).toEqual({ label: 'Visita qua, 16/12, 15h30', tone: 'default' });
  });

  it('formats an upcoming task with its title and day', () => {
    expect(
      cardNextActionView(
        {
          kind: 'task',
          at: '2026-12-14T20:00:00.000Z',
          title: 'Follow-up 2 de 3',
          overdue: false,
        },
        now,
      ),
    ).toEqual({ label: 'Follow-up 2 de 3 · hoje', tone: 'default' });
  });

  it('flags an overdue task with the alert tone', () => {
    expect(
      cardNextActionView(
        {
          kind: 'task',
          at: '2026-12-11T13:00:00.000Z',
          title: 'Enviar condições de pagamento',
          overdue: true,
        },
        now,
      ),
    ).toEqual({
      label: 'Enviar condições de pagamento · atrasada',
      tone: 'alert',
    });
  });
});
