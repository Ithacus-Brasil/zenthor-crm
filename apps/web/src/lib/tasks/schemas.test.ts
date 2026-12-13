import { describe, expect, it } from 'vitest';
import { taskFormSchema } from './schemas';

describe('taskFormSchema', () => {
  it('accepts a task time with arbitrary minutes', () => {
    expect(
      taskFormSchema.safeParse({
        title: 'Reagendar visita',
        type: 'visit',
        contactId: null,
        assigneeId: '11111111-1111-4111-8111-111111111111',
        dueDate: '2026-12-12',
        dueTime: '10:17',
        priority: 'normal',
        suggestedMessage: null,
      }).success,
    ).toBe(true);
  });
});
