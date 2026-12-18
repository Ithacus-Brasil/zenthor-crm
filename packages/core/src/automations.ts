import {
  isWithinOpeningHours,
  nextOpeningTime,
  type Holiday,
  type OpeningHours,
} from './opening-hours.js';
import { zonedLocalDayKey } from './zoned-time.js';

export type AutomationSkipReason =
  | 'automations_disabled'
  | 'template_disabled'
  | 'opt_out'
  | 'automations_paused'
  | 'visit_not_scheduled'
  | 'expired'
  | 'lead_messaged_today'
  | 'daily_cap'
  | 'outside_opening_hours'
  | 'min_gap'
  | 'no_channel'
  | 'other_inbox';

export type AutomationDecision =
  | { action: 'send' }
  | {
      action: 'defer';
      until: Date;
      reason: 'outside_opening_hours' | 'min_gap' | 'channel_offline';
    }
  | { action: 'skip'; reason: AutomationSkipReason };

export type AutomatedSendContext = {
  code: 'M5' | 'M6';
  now: Date;
  timezone: string;
  visit: { status: string; startsAt: Date };
  globalEnabled: boolean;
  templateEnabled: boolean;
  contact: { optOut: boolean; automationsPaused: boolean };
  conversationInbox: 'sales' | 'other' | null;
  channelExists: boolean;
  channelConnected: boolean;
  lastInboundAt: Date | null;
  automatedSentToday: number;
  lastAutomatedAt: Date | null;
  hours: OpeningHours;
  holidays: Holiday[];
};

const MINUTE_MS = 60_000;
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

function withinOpeningHours(
  at: Date,
  hours: OpeningHours,
  holidays: Holiday[],
  timezone: string,
) {
  return isWithinOpeningHours(
    at,
    new Date(at.getTime() + 1),
    hours,
    holidays,
    timezone,
  );
}

function openingTimeAfter(
  at: Date,
  hours: OpeningHours,
  holidays: Holiday[],
  timezone: string,
): Date | null {
  try {
    return nextOpeningTime(at, hours, holidays, timezone);
  } catch {
    return null;
  }
}

function deferOutsideOpeningHours(
  context: AutomatedSendContext,
  startThresholdMs: number,
): AutomationDecision {
  const next = openingTimeAfter(
    context.now,
    context.hours,
    context.holidays,
    context.timezone,
  );

  if (
    next &&
    next.getTime() < context.visit.startsAt.getTime() - startThresholdMs
  ) {
    return { action: 'defer', until: next, reason: 'outside_opening_hours' };
  }

  return { action: 'skip', reason: 'outside_opening_hours' };
}

function decideMinimumGap(
  context: AutomatedSendContext,
  until: Date,
): AutomationDecision {
  if (until.getTime() >= context.visit.startsAt.getTime()) {
    return { action: 'skip', reason: 'min_gap' };
  }

  if (
    withinOpeningHours(until, context.hours, context.holidays, context.timezone)
  ) {
    return { action: 'defer', until, reason: 'min_gap' };
  }

  const next = openingTimeAfter(
    until,
    context.hours,
    context.holidays,
    context.timezone,
  );
  if (next && next.getTime() < context.visit.startsAt.getTime()) {
    return { action: 'defer', until: next, reason: 'outside_opening_hours' };
  }

  return { action: 'skip', reason: 'min_gap' };
}

export function decideAutomatedSend(
  context: AutomatedSendContext,
): AutomationDecision {
  const { code, now, visit } = context;

  if (visit.status !== 'scheduled') {
    return { action: 'skip', reason: 'visit_not_scheduled' };
  }
  if (now.getTime() >= visit.startsAt.getTime()) {
    return { action: 'skip', reason: 'expired' };
  }
  if (!context.globalEnabled) {
    return { action: 'skip', reason: 'automations_disabled' };
  }
  if (code === 'M5' && !context.templateEnabled) {
    return { action: 'skip', reason: 'template_disabled' };
  }
  if (context.contact.optOut) {
    return { action: 'skip', reason: 'opt_out' };
  }
  if (context.contact.automationsPaused) {
    return { action: 'skip', reason: 'automations_paused' };
  }
  if (context.conversationInbox === 'other') {
    return { action: 'skip', reason: 'other_inbox' };
  }
  if (
    code === 'M5' &&
    context.lastInboundAt &&
    zonedLocalDayKey(context.lastInboundAt, context.timezone) ===
      zonedLocalDayKey(visit.startsAt, context.timezone)
  ) {
    return { action: 'skip', reason: 'lead_messaged_today' };
  }
  if (
    !withinOpeningHours(now, context.hours, context.holidays, context.timezone)
  ) {
    return deferOutsideOpeningHours(
      context,
      code === 'M6' ? 15 * MINUTE_MS : 0,
    );
  }
  if (code === 'M5' && context.automatedSentToday >= 1) {
    return { action: 'skip', reason: 'daily_cap' };
  }
  if (
    code === 'M5' &&
    context.lastAutomatedAt &&
    now.getTime() - context.lastAutomatedAt.getTime() < FOUR_HOURS_MS
  ) {
    const until = new Date(context.lastAutomatedAt.getTime() + FOUR_HOURS_MS);
    return decideMinimumGap(context, until);
  }
  if (!context.channelExists) {
    return { action: 'skip', reason: 'no_channel' };
  }
  if (!context.channelConnected) {
    return {
      action: 'defer',
      until: new Date(now.getTime() + MINUTE_MS),
      reason: 'channel_offline',
    };
  }

  return { action: 'send' };
}
