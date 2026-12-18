import { describe, expect, it } from 'vitest';
import {
  STALLED_DAYS,
  countPipelineCards,
  formatRelativeMessageTime,
  groupPipelineCards,
  hasPipelineConversation,
  nextActionLabel,
  saoPauloDate,
  saoPauloMonthStart,
  stalledDays,
  wonCardDateLabel,
} from './board';

describe('pipeline board helpers', () => {
  it('uses a three-day stalled threshold', () => {
    expect(STALLED_DAYS).toBe(3);
  });

  it('groups cards by stage and counts each group', () => {
    const cards = [
      { id: 'a', stageId: 'new' },
      { id: 'b', stageId: 'qualified' },
      { id: 'c', stageId: 'new' },
    ];

    expect(
      groupPipelineCards(cards)
        .get('new')
        ?.map(({ id }) => id),
    ).toEqual(['a', 'c']);
    expect([...countPipelineCards(cards)]).toEqual([
      ['new', 2],
      ['qualified', 1],
    ]);
  });

  it('excludes contacts with only conversations in Outros', () => {
    const conversations = [
      { contact_id: 'other-only', inbox: 'other' },
      { contact_id: 'both', inbox: 'other' },
      { contact_id: 'both', inbox: 'sales' },
    ];

    expect(hasPipelineConversation('no-conversation', conversations)).toBe(
      true,
    );
    expect(hasPipelineConversation('other-only', conversations)).toBe(false);
    expect(hasPipelineConversation('both', conversations)).toBe(true);
  });

  it('formats relative message time and next action', () => {
    const now = new Date('2026-06-10T15:00:00.000Z');

    expect(formatRelativeMessageTime('2026-06-10T14:59:30.000Z', now)).toBe(
      'agora',
    );
    expect(formatRelativeMessageTime('2026-06-10T14:55:00.000Z', now)).toBe(
      'há 5 min',
    );
    expect(formatRelativeMessageTime('2026-06-10T12:00:00.000Z', now)).toBe(
      'há 3 h',
    );
    expect(formatRelativeMessageTime('2026-06-08T15:00:00.000Z', now)).toBe(
      'há 2 dias',
    );
    expect(formatRelativeMessageTime('2026-06-09T15:00:00.000Z', now)).toBe(
      'há 1 dia',
    );
    expect(nextActionLabel('in', '2026-06-10T14:55:00.000Z', now)).toBe(
      'Responder cliente · há 5 min',
    );
    expect(nextActionLabel('out', '2026-06-10T12:00:00.000Z', now)).toBe(
      'Aguardando resposta · há 3 h',
    );
    expect(nextActionLabel(null, null, now)).toBe('Sem mensagens');
  });

  it('counts stalled calendar days in São Paulo', () => {
    const now = new Date('2026-04-05T02:30:00.000Z');

    expect(stalledDays('2026-04-02T02:50:00.000Z', now)).toBe(3);
    expect(stalledDays('2026-04-03T02:50:00.000Z', now)).toBeNull();
    expect(stalledDays(null, now)).toBeNull();
  });

  it('uses the current São Paulo month boundary', () => {
    expect(saoPauloMonthStart(new Date('2026-03-01T02:30:00.000Z'))).toBe(
      '2026-02-01T03:00:00.000Z',
    );
    expect(saoPauloMonthStart(new Date('2026-03-01T03:30:00.000Z'))).toBe(
      '2026-03-01T03:00:00.000Z',
    );
  });

  it('converts sale timestamps to São Paulo calendar dates', () => {
    expect(saoPauloDate('2026-06-01T02:30:00.000Z')).toBe('2026-05-31');
    expect(saoPauloDate('2026-06-01T03:30:00.000Z')).toBe('2026-06-01');
  });

  it('labels won cards by delivery date or sold date', () => {
    const today = '2026-06-10';

    expect(
      wonCardDateLabel(
        { delivery_date: '2026-06-15', sold_at: '2026-06-01T15:00:00.000Z' },
        today,
      ),
    ).toBe('Entrega em 15/06');
    expect(
      wonCardDateLabel(
        { delivery_date: '2026-06-10', sold_at: '2026-06-01T15:00:00.000Z' },
        today,
      ),
    ).toBe('Entregue em 10/06');
    expect(
      wonCardDateLabel(
        { delivery_date: null, sold_at: '2026-06-10T15:00:00.000Z' },
        today,
      ),
    ).toBe('Vendido em 10/06');
  });
});
