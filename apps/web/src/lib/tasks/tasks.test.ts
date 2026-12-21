import { describe, expect, it } from 'vitest';
import {
  nextTaskDueAt,
  preferredTaskConversationId,
  futureTaskVisitAt,
  resolveTaskMessage,
  taskVisitTimeLabel,
  taskCounters,
  taskDueLabel,
  taskOriginLabel,
  taskConversationMatches,
  taskSection,
  indexNextScheduledVisitTimes,
  groupBackInStockTasks,
  recoveryLostDate,
  taskAutomationImageCode,
} from './tasks';

describe('task automation images', () => {
  it.each([
    { origin: 'post_visit', code: 'M7' },
    { origin: 'no_show', code: 'M8' },
    { origin: 'cadence', code: 'M9' },
    { origin: 'recovery', code: 'M10' },
    { origin: 'back_in_stock', code: 'M11' },
  ] as const)('maps $origin to $code', ({ origin, code }) => {
    expect(taskAutomationImageCode(origin)).toBe(code);
  });

  it('does not add images for other task origins', () => {
    expect(taskAutomationImageCode('manual')).toBeNull();
    expect(taskAutomationImageCode('reschedule')).toBeNull();
    expect(taskAutomationImageCode(null)).toBeNull();
  });
});

describe('task message visit time', () => {
  it('formats the next visit time in São Paulo and leaves it unresolved when absent', () => {
    expect(taskVisitTimeLabel('2026-12-12T13:00:00.000Z')).toBe('10h');
    expect(taskVisitTimeLabel('2026-12-12T13:30:00.000Z')).toBe('10h30');
    expect(
      resolveTaskMessage('Sua visita é às {time}.', {
        nextVisitAt: '2026-12-12T13:30:00.000Z',
      }).text,
    ).toBe('Sua visita é às 10h30.');
    expect(
      resolveTaskMessage('Sua visita é às {time}.', {
        nextVisitAt: null,
      }).unresolvedVariables,
    ).toEqual(['time']);
  });

  it('leaves the visit time unresolved after the scheduled start', () => {
    const now = new Date('2026-12-12T13:00:00.000Z');
    const nextVisitAt = futureTaskVisitAt('2026-12-12T12:59:00.000Z', now);
    const resolution = resolveTaskMessage('Visita às {time}.', {
      nextVisitAt,
    });

    expect(nextVisitAt).toBeNull();
    expect(resolution.unresolvedVariables).toEqual(['time']);
  });

  it('indexes each contact’s earliest future scheduled visit', () => {
    const now = new Date('2026-12-12T13:00:00.000Z');
    expect(
      indexNextScheduledVisitTimes(
        [
          { contact_id: 'contact-1', starts_at: '2026-12-12T12:59:00.000Z' },
          { contact_id: 'contact-1', starts_at: '2026-12-12T14:00:00.000Z' },
          { contact_id: 'contact-2', starts_at: '2026-12-12T13:30:00.000Z' },
          { contact_id: 'contact-1', starts_at: '2026-12-12T13:00:00.000Z' },
        ],
        now,
      ),
    ).toEqual(
      new Map([
        ['contact-1', '2026-12-12T14:00:00.000Z'],
        ['contact-2', '2026-12-12T13:30:00.000Z'],
      ]),
    );
  });
});

describe('task conversations', () => {
  it('prefers sales and falls back to the newest conversation in any inbox', () => {
    expect(
      preferredTaskConversationId([
        { id: 'other-newest', inbox: 'other' },
        { id: 'sales-older', inbox: 'sales' },
      ]),
    ).toBe('sales-older');
    expect(
      preferredTaskConversationId([{ id: 'other-newest', inbox: 'other' }]),
    ).toBe('other-newest');
    expect(preferredTaskConversationId([])).toBeNull();
  });

  it('allows the task draft only on the preferred contact conversation', () => {
    const otherOnly = [{ id: 'other-1', inbox: 'other' as const }];
    const withSales = [
      { id: 'other-1', inbox: 'other' as const },
      { id: 'sales-1', inbox: 'sales' as const },
    ];

    expect(
      taskConversationMatches('contact-1', 'contact-1', 'other-1', otherOnly),
    ).toBe(true);
    expect(
      taskConversationMatches('contact-1', 'contact-1', 'other-1', withSales),
    ).toBe(false);
    expect(
      taskConversationMatches('contact-1', 'contact-2', 'other-1', otherOnly),
    ).toBe(false);
  });
});

describe('back-in-stock task grouping', () => {
  it('groups open tasks by variant and assignee, ordered by earliest due date', () => {
    const tasks = [
      {
        id: 'later',
        origin: 'back_in_stock' as const,
        status: 'open',
        variant_id: 'variant-1',
        assignee_id: 'seller-1',
        due_at: '2026-12-12T16:00:00.000Z',
      },
      {
        id: 'individual',
        origin: 'manual' as const,
        status: 'open',
        variant_id: null,
        assignee_id: 'seller-1',
        due_at: '2026-12-12T15:30:00.000Z',
      },
      {
        id: 'earlier',
        origin: 'back_in_stock' as const,
        status: 'open',
        variant_id: 'variant-1',
        assignee_id: 'seller-1',
        due_at: '2026-12-12T15:00:00.000Z',
      },
      {
        id: 'done',
        origin: 'back_in_stock' as const,
        status: 'done',
        variant_id: 'variant-1',
        assignee_id: 'seller-1',
        due_at: '2026-12-12T14:00:00.000Z',
      },
      {
        id: 'other-seller',
        origin: 'back_in_stock' as const,
        status: 'open',
        variant_id: 'variant-1',
        assignee_id: 'seller-2',
        due_at: '2026-12-12T17:00:00.000Z',
      },
    ];

    const result = groupBackInStockTasks(tasks);

    expect(result.map((item) => item.kind)).toEqual([
      'task',
      'back_in_stock_group',
      'task',
      'back_in_stock_group',
    ]);
    expect(result[1]).toMatchObject({
      kind: 'back_in_stock_group',
      due_at: '2026-12-12T15:00:00.000Z',
      tasks: [{ id: 'earlier' }, { id: 'later' }],
    });
    expect(result[3]).toMatchObject({
      kind: 'back_in_stock_group',
      assignee_id: 'seller-2',
      tasks: [{ id: 'other-seller' }],
    });
  });

  it('formats the lost date in São Paulo', () => {
    expect(recoveryLostDate('2026-11-11T02:30:00.000Z')).toBe('10/11');
  });
});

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
