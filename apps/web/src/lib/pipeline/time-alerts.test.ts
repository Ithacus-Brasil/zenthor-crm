import { describe, expect, it } from 'vitest';
import { cardTimeAlert, formatElapsed } from './time-alerts';

const now = Date.parse('2026-06-12T12:00:00.000Z');
const thresholds = { qualifiedMinutes: 30, unansweredMinutes: 30 };

function minutesAgo(minutes: number) {
  return new Date(now - minutes * 60_000).toISOString();
}

function minutesFromNow(minutes: number) {
  return new Date(now + minutes * 60_000).toISOString();
}

describe('cardTimeAlert', () => {
  it('alerts on qualified cards at the configured minute boundary', () => {
    const input = {
      stage: { phase: 'sales' as const, system_kind: 'qualified' as const },
      lastMessageAt: null,
      lastMessageDirection: null,
      thresholds,
      now,
    };

    expect(
      cardTimeAlert({ ...input, stageEnteredAt: minutesAgo(29) }),
    ).toBeNull();
    expect(cardTimeAlert({ ...input, stageEnteredAt: minutesAgo(30) })).toEqual(
      { kind: 'qualified_idle', minutes: 30 },
    );
  });

  it('alerts on unanswered sales cards at the configured minute boundary', () => {
    const input = {
      stage: { phase: 'sales' as const, system_kind: 'negotiating' as const },
      stageEnteredAt: null,
      lastMessageDirection: 'in' as const,
      thresholds,
      now,
    };

    expect(
      cardTimeAlert({ ...input, lastMessageAt: minutesAgo(29) }),
    ).toBeNull();
    expect(cardTimeAlert({ ...input, lastMessageAt: minutesAgo(30) })).toEqual({
      kind: 'unanswered',
      minutes: 30,
    });
  });

  it('does not treat an outbound message as unanswered', () => {
    expect(
      cardTimeAlert({
        stage: { phase: 'sales', system_kind: 'negotiating' },
        stageEnteredAt: null,
        lastMessageAt: minutesAgo(60),
        lastMessageDirection: 'out',
        thresholds,
        now,
      }),
    ).toBeNull();
  });

  it('does not alert on won or lost sales cards', () => {
    for (const system_kind of ['won', 'lost'] as const) {
      expect(
        cardTimeAlert({
          stage: { phase: 'sales', system_kind },
          stageEnteredAt: minutesAgo(60),
          lastMessageAt: minutesAgo(60),
          lastMessageDirection: 'in',
          thresholds,
          now,
        }),
      ).toBeNull();
    }
  });

  it('does not alert on non-qualified presales cards', () => {
    expect(
      cardTimeAlert({
        stage: { phase: 'presales', system_kind: 'new_lead' },
        stageEnteredAt: minutesAgo(60),
        lastMessageAt: minutesAgo(60),
        lastMessageDirection: 'in',
        thresholds,
        now,
      }),
    ).toBeNull();
  });

  it('allows unanswered alerts on qualified and custom sales stages', () => {
    for (const system_kind of ['qualified', null] as const) {
      expect(
        cardTimeAlert({
          stage: { phase: 'sales', system_kind },
          stageEnteredAt: null,
          lastMessageAt: minutesAgo(30),
          lastMessageDirection: 'in',
          thresholds,
          now,
        }),
      ).toEqual({ kind: 'unanswered', minutes: 30 });
    }
  });

  it('ignores null and future timestamps', () => {
    const qualifiedStage = {
      phase: 'sales' as const,
      system_kind: 'qualified' as const,
    };
    const salesStage = {
      phase: 'sales' as const,
      system_kind: 'negotiating' as const,
    };

    expect(
      cardTimeAlert({
        stage: qualifiedStage,
        stageEnteredAt: null,
        lastMessageAt: null,
        lastMessageDirection: null,
        thresholds,
        now,
      }),
    ).toBeNull();
    expect(
      cardTimeAlert({
        stage: qualifiedStage,
        stageEnteredAt: minutesFromNow(1),
        lastMessageAt: null,
        lastMessageDirection: null,
        thresholds,
        now,
      }),
    ).toBeNull();
    expect(
      cardTimeAlert({
        stage: salesStage,
        stageEnteredAt: null,
        lastMessageAt: null,
        lastMessageDirection: 'in',
        thresholds,
        now,
      }),
    ).toBeNull();
    expect(
      cardTimeAlert({
        stage: salesStage,
        stageEnteredAt: null,
        lastMessageAt: minutesFromNow(1),
        lastMessageDirection: 'in',
        thresholds,
        now,
      }),
    ).toBeNull();
  });

  it('does not alert when there is no stage', () => {
    expect(
      cardTimeAlert({
        stage: undefined,
        stageEnteredAt: minutesAgo(60),
        lastMessageAt: minutesAgo(60),
        lastMessageDirection: 'in',
        thresholds,
        now,
      }),
    ).toBeNull();
  });
});

describe('formatElapsed', () => {
  it('formats minutes, hours, and days', () => {
    expect(formatElapsed(45)).toBe('45 min');
    expect(formatElapsed(120)).toBe('2 h');
    expect(formatElapsed(1440)).toBe('1 dia');
    expect(formatElapsed(4320)).toBe('3 dias');
  });
});
