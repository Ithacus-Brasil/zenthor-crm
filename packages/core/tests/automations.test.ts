import { describe, expect, it } from 'vitest';
import {
  decideAutomatedSend,
  TIMEZONE,
  type AutomatedSendContext,
} from '../src/index.js';

const hours: AutomatedSendContext['hours'] = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  ...([1, 2, 3, 4, 5] as const).map((weekday) => ({
    weekday,
    opensAt: '08:00' as const,
    closesAt: '18:00' as const,
    closed: false,
  })),
  {
    weekday: 6,
    opensAt: '08:00',
    closesAt: '12:00',
    closed: false,
  },
];

function context(
  overrides: Partial<AutomatedSendContext> = {},
): AutomatedSendContext {
  const now = new Date('2026-12-16T12:00:00.000Z');
  const base: AutomatedSendContext = {
    code: 'M5',
    now,
    timezone: TIMEZONE,
    visit: {
      status: 'scheduled',
      startsAt: new Date('2026-12-16T13:00:00.000Z'),
    },
    globalEnabled: true,
    templateEnabled: true,
    contact: { optOut: false, automationsPaused: false },
    conversationInbox: null,
    channelExists: true,
    channelConnected: true,
    lastInboundAt: null,
    automatedSentToday: 0,
    lastAutomatedAt: null,
    hours,
    holidays: [],
  };
  return {
    ...base,
    ...overrides,
    visit: { ...base.visit, ...overrides.visit },
    contact: { ...base.contact, ...overrides.contact },
  };
}

describe('decideAutomatedSend', () => {
  it('checks visit state and expiry before global settings', () => {
    expect(
      decideAutomatedSend(
        context({
          globalEnabled: false,
          visit: {
            status: 'attended',
            startsAt: new Date('2026-12-16T13:00Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'visit_not_scheduled' });
    expect(
      decideAutomatedSend(
        context({
          globalEnabled: false,
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-16T12:00Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'expired' });
  });

  it('skips globally disabled messages and disabled M5 templates', () => {
    expect(decideAutomatedSend(context({ globalEnabled: false }))).toEqual({
      action: 'skip',
      reason: 'automations_disabled',
    });
    expect(decideAutomatedSend(context({ templateEnabled: false }))).toEqual({
      action: 'skip',
      reason: 'template_disabled',
    });
    expect(
      decideAutomatedSend(
        context({
          globalEnabled: false,
          templateEnabled: false,
          contact: { optOut: true, automationsPaused: true },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'automations_disabled' });
    expect(
      decideAutomatedSend(
        context({
          templateEnabled: false,
          contact: { optOut: true, automationsPaused: true },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'template_disabled' });
  });

  it('applies opt-out before paused-contact and inbox rules', () => {
    expect(
      decideAutomatedSend(
        context({
          contact: { optOut: true, automationsPaused: true },
          conversationInbox: 'other',
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'opt_out' });
    expect(
      decideAutomatedSend(
        context({
          contact: { optOut: false, automationsPaused: true },
          conversationInbox: 'other',
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'automations_paused' });
  });

  it('skips other-inbox contacts before evaluating M5 inbound activity', () => {
    expect(
      decideAutomatedSend(
        context({
          conversationInbox: 'other',
          lastInboundAt: new Date('2026-12-16T11:00:00.000Z'),
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'other_inbox' });
  });

  it('uses the visit local day for M5 inbound suppression', () => {
    expect(
      decideAutomatedSend(
        context({
          lastInboundAt: new Date('2026-12-16T02:59:00.000Z'),
        }),
      ),
    ).toEqual({ action: 'send' });
    expect(
      decideAutomatedSend(
        context({
          lastInboundAt: new Date('2026-12-16T03:01:00.000Z'),
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'lead_messaged_today' });
  });

  it('defers after closing to the next opening before the visit', () => {
    expect(
      decideAutomatedSend(
        context({
          now: new Date('2026-12-15T21:30:00.000Z'),
        }),
      ),
    ).toEqual({
      action: 'defer',
      until: new Date('2026-12-16T11:00:00.000Z'),
      reason: 'outside_opening_hours',
    });
  });

  it('skips when the next opening crosses the visit start', () => {
    expect(
      decideAutomatedSend(
        context({
          now: new Date('2026-12-15T21:30:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-16T10:45:00.000Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'outside_opening_hours' });
  });

  it('applies M6’s fifteen-minute start buffer to opening-hour deferrals', () => {
    expect(
      decideAutomatedSend(
        context({
          code: 'M6',
          now: new Date('2026-12-15T21:30:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-16T11:10:00.000Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'outside_opening_hours' });
  });

  it('skips on a holiday and resumes on the next open day', () => {
    expect(
      decideAutomatedSend(
        context({
          holidays: [{ date: '2026-12-16' }],
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-17T13:00:00.000Z'),
          },
        }),
      ),
    ).toEqual({
      action: 'defer',
      until: new Date('2026-12-17T11:00:00.000Z'),
      reason: 'outside_opening_hours',
    });
  });

  it('skips Saturday noon when the next opening is after the visit', () => {
    expect(
      decideAutomatedSend(
        context({
          now: new Date('2026-12-19T15:00:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-21T10:45:00.000Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'outside_opening_hours' });
  });

  it('enforces the M5 daily cap before the minimum gap', () => {
    expect(
      decideAutomatedSend(
        context({
          automatedSentToday: 1,
          lastAutomatedAt: new Date('2026-12-16T11:30:00.000Z'),
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'daily_cap' });
  });

  it('defers M5 until the four-hour minimum gap inside opening hours', () => {
    expect(
      decideAutomatedSend(
        context({
          lastAutomatedAt: new Date('2026-12-16T11:00:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-16T17:00:00.000Z'),
          },
        }),
      ),
    ).toEqual({
      action: 'defer',
      until: new Date('2026-12-16T15:00:00.000Z'),
      reason: 'min_gap',
    });
  });

  it('skips when the M5 minimum gap crosses the visit start', () => {
    expect(
      decideAutomatedSend(
        context({
          lastAutomatedAt: new Date('2026-12-16T11:00:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-16T14:00:00.000Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'min_gap' });
  });

  it('moves a minimum-gap deferral to the next opening', () => {
    expect(
      decideAutomatedSend(
        context({
          now: new Date('2026-12-16T20:00:00.000Z'),
          lastAutomatedAt: new Date('2026-12-16T17:00:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-17T13:00:00.000Z'),
          },
        }),
      ),
    ).toEqual({
      action: 'defer',
      until: new Date('2026-12-17T11:00:00.000Z'),
      reason: 'outside_opening_hours',
    });
  });

  it('skips a minimum-gap deferral when the next opening reaches the visit', () => {
    expect(
      decideAutomatedSend(
        context({
          now: new Date('2026-12-16T20:00:00.000Z'),
          lastAutomatedAt: new Date('2026-12-16T17:30:00.000Z'),
          visit: {
            status: 'scheduled',
            startsAt: new Date('2026-12-17T11:00:00.000Z'),
          },
        }),
      ),
    ).toEqual({ action: 'skip', reason: 'min_gap' });
  });

  it('exempts M6 from M5’s template, daily-cap, and minimum-gap checks', () => {
    expect(
      decideAutomatedSend(
        context({
          code: 'M6',
          templateEnabled: false,
          automatedSentToday: 10,
          lastAutomatedAt: new Date('2026-12-16T11:30:00.000Z'),
        }),
      ),
    ).toEqual({ action: 'send' });
  });

  it('skips a missing channel and defers an offline channel', () => {
    expect(
      decideAutomatedSend(
        context({ channelExists: false, channelConnected: false }),
      ),
    ).toEqual({ action: 'skip', reason: 'no_channel' });

    const now = new Date('2026-12-16T12:00:00.000Z');
    expect(
      decideAutomatedSend(context({ now, channelConnected: false })),
    ).toEqual({
      action: 'defer',
      until: new Date(now.getTime() + 60_000),
      reason: 'channel_offline',
    });
  });

  it('sends with no existing conversation when the other rules allow it', () => {
    expect(decideAutomatedSend(context({ conversationInbox: null }))).toEqual({
      action: 'send',
    });
  });
});
