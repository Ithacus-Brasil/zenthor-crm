import type { Database } from '@zenthor/db';

export type TimeAlertThresholds = {
  qualifiedMinutes: number;
  unansweredMinutes: number;
};

export type CardTimeAlert = {
  kind: 'qualified_idle' | 'unanswered';
  minutes: number;
};

type StageSystemKind = Database['public']['Enums']['stage_system_kind'];

function elapsedMinutes(timestamp: string | null, now: number) {
  if (!timestamp) return null;

  const elapsed = Math.floor((now - new Date(timestamp).getTime()) / 60_000);
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
}

export function cardTimeAlert(input: {
  stage:
    | { phase: 'presales' | 'sales'; system_kind: StageSystemKind | null }
    | undefined;
  stageEnteredAt: string | null;
  lastMessageAt: string | null;
  lastMessageDirection: 'in' | 'out' | null;
  thresholds: TimeAlertThresholds;
  now: number;
}): CardTimeAlert | null {
  if (!input.stage) return null;

  if (input.stage.system_kind === 'qualified') {
    const minutes = elapsedMinutes(input.stageEnteredAt, input.now);
    if (minutes !== null && minutes >= input.thresholds.qualifiedMinutes) {
      return { kind: 'qualified_idle', minutes };
    }
  }

  if (
    input.stage.phase === 'sales' &&
    input.stage.system_kind !== 'won' &&
    input.stage.system_kind !== 'lost' &&
    input.lastMessageDirection === 'in'
  ) {
    const minutes = elapsedMinutes(input.lastMessageAt, input.now);
    if (minutes !== null && minutes >= input.thresholds.unansweredMinutes) {
      return { kind: 'unanswered', minutes };
    }
  }

  return null;
}

export function formatElapsed(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h`;

  const days = Math.floor(minutes / 1440);
  return days === 1 ? '1 dia' : `${days} dias`;
}
