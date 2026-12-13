import { describe, expect, it } from 'vitest';
import {
  nextTaskDueAt,
  taskCounters,
  taskDueLabel,
  taskOriginLabel,
  taskSection,
} from './tasks';

describe('task sections', () => {
  it('buckets due dates by the São Paulo day around midnight', () => {
    const beforeMidnight = new Date('2026-12-13T02:59:00.000Z');

    expect(taskSection('2026-12-13T02:58:00.000Z', beforeMidnight)).toBe(
      'today',
    );
    expect(taskSection('2026-12-13T03:00:00.000Z', beforeMidnight)).toBe(
      'upcoming',
    );
    expect(
      taskSection(
        '2026-12-13T02:58:00.000Z',
        new Date('2026-12-13T03:01:00.000Z'),
      ),
    ).toBe('overdue');
  });

  it('includes tomorrow through seven days ahead and excludes later tasks', () => {
    const now = new Date('2026-12-12T15:00:00.000Z');

    expect(taskSection('2026-12-13T15:00:00.000Z', now)).toBe('upcoming');
    expect(taskSection('2026-12-19T15:00:00.000Z', now)).toBe('upcoming');
    expect(taskSection('2026-12-20T15:00:00.000Z', now)).toBeNull();
  });

  it('counts only open tasks in each visible time section', () => {
    expect(
      taskCounters(
        [
          { due_at: '2026-12-11T15:00:00.000Z', status: 'open' },
          { due_at: '2026-12-12T15:00:00.000Z', status: 'open' },
          { due_at: '2026-12-13T15:00:00.000Z', status: 'open' },
          { due_at: '2026-12-13T15:00:00.000Z', status: 'done' },
          { due_at: '2026-12-22T15:00:00.000Z', status: 'open' },
        ],
        new Date('2026-12-12T15:00:00.000Z'),
      ),
    ).toEqual({ overdue: 1, today: 1, upcoming: 1 });
  });
});

describe('default task due time', () => {
  it('rounds up to the next half-hour in São Paulo', () => {
    expect(
      nextTaskDueAt(new Date('2026-12-12T13:17:00.000Z')).toISOString(),
    ).toBe('2026-12-12T13:30:00.000Z');
    expect(
      nextTaskDueAt(new Date('2026-12-12T13:30:00.000Z')).toISOString(),
    ).toBe('2026-12-12T14:00:00.000Z');
    expect(
      nextTaskDueAt(new Date('2026-12-12T02:45:00.000Z')).toISOString(),
    ).toBe('2026-12-12T03:00:00.000Z');
  });
});

describe('task due labels', () => {
  const now = new Date('2026-12-12T15:00:00.000Z');

  it('labels overdue dates and highlights an overdue task', () => {
    expect(taskDueLabel('2026-12-11T15:00:00.000Z', now)).toEqual({
      label: 'Venceu ontem',
      tone: 'alerta',
    });
    expect(taskDueLabel('2026-12-10T15:00:00.000Z', now)).toEqual({
      label: 'Venceu 10/12',
      tone: 'alerta',
    });
  });

  it('shows the local time or Hoje and highlights past times today', () => {
    expect(taskDueLabel('2026-12-12T17:00:00.000Z', now)).toEqual({
      label: '14:00',
      tone: 'texto2',
    });
    expect(taskDueLabel('2026-12-12T11:00:00.000Z', now)).toEqual({
      label: '08:00',
      tone: 'atencao',
    });
    expect(taskDueLabel('2026-12-12T03:00:00.000Z', now)).toEqual({
      label: 'Hoje',
      tone: 'atencao',
    });
  });
});

describe('task origin labels', () => {
  it('uses origin labels for generated tasks and type labels for manual tasks', () => {
    expect(taskOriginLabel('cadence', 'whatsapp')).toBe('Follow-up');
    expect(taskOriginLabel('recovery', 'call')).toBe('Retomada');
    expect(taskOriginLabel('post_visit', 'other')).toBe('Pós-visita');
    expect(taskOriginLabel('no_show', 'visit')).toBe('Reagendar');
    expect(taskOriginLabel('reschedule', 'visit')).toBe('Reagendar');
    expect(taskOriginLabel('back_in_stock', 'whatsapp')).toBe(
      'Volta ao estoque',
    );
    expect(taskOriginLabel('manual', 'call')).toBe('Ligação');
    expect(taskOriginLabel('manual', 'whatsapp')).toBe('WhatsApp');
    expect(taskOriginLabel('manual', 'visit')).toBe('Visita');
    expect(taskOriginLabel('manual', 'other')).toBe('Outro');
  });
});
