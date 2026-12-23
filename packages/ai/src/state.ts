import type {
  ContactSnapshot,
  HistoryMessage,
  InventoryItem,
} from './config-snapshot.js';
import { resolveModel } from './slots.js';
import { parseAgentPlan } from './tools.js';
import type { AgentPlan } from './tools.js';

export type PreviousTurn = {
  createdAt: string;
  plan: AgentPlan | null;
  superseded?: boolean;
  toolCalls: {
    name: string;
    arguments: unknown;
    result: unknown;
  }[];
};

export function toPreviousTurn({
  createdAt,
  plan,
  superseded,
  toolCalls,
}: {
  createdAt: string;
  plan: unknown;
  superseded?: boolean;
  toolCalls: unknown;
}): PreviousTurn {
  return {
    createdAt,
    plan: parseAgentPlan(plan),
    ...(superseded === undefined ? {} : { superseded }),
    toolCalls: Array.isArray(toolCalls)
      ? toolCalls.flatMap((value) => {
          const call = record(value);
          return typeof call.name === 'string'
            ? [
                {
                  name: call.name,
                  arguments: call.arguments,
                  result: call.result,
                },
              ]
            : [];
        })
      : [],
  };
}

export type ConversationSlotState = {
  value: string | null;
  known: boolean;
  asked: number;
  ignoredLastTurn: boolean;
  settled: boolean;
};

export type QualificationSlot = 'name' | 'model' | 'city';

export type ConversationState = {
  greeted: boolean;
  lineupShown: boolean;
  modelsShown: string[];
  name: ConversationSlotState;
  model: ConversationSlotState;
  city: ConversationSlotState;
  nextAskSlot: QualificationSlot | null;
  openQuestions: string[];
};

export function nextQualificationSlot(
  state: Pick<ConversationState, 'name' | 'model' | 'city'>,
): QualificationSlot | null {
  const candidates = (['name', 'model', 'city'] as const).filter((key) => {
    const candidate = state[key];
    return !candidate.known && !candidate.settled && !candidate.ignoredLastTurn;
  });
  return candidates[0] ?? null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function sentCount(value: unknown): number {
  const sent = record(value).sent;
  return typeof sent === 'number' ? sent : 0;
}

function addUnique(labels: string[], label: unknown): void {
  if (
    typeof label === 'string' &&
    label.length > 0 &&
    !labels.includes(label)
  ) {
    labels.push(label);
  }
}

export function computeConversationState({
  history,
  previousTurns,
  contact,
  inventory,
}: {
  history: HistoryMessage[];
  previousTurns: PreviousTurn[];
  contact: ContactSnapshot;
  inventory: InventoryItem[];
}): ConversationState {
  const greeted = history.some(
    (message) =>
      message.direction === 'out' &&
      ['ai', 'user', 'automation'].includes(message.senderKind),
  );
  let lineupShown = false;
  const modelsShown: string[] = [];

  for (const turn of previousTurns) {
    for (const call of turn.toolCalls) {
      if (
        call.name === 'send_lineup' &&
        typeof call.result === 'object' &&
        call.result !== null &&
        !('error' in call.result) &&
        (!turn.superseded || sentCount(call.result) > 0)
      ) {
        lineupShown = true;
      }
      if (sentCount(call.result) === 0) continue;

      if (call.name === 'send_lineup') {
        const models = record(call.result).models;
        if (Array.isArray(models)) {
          for (const model of models) addUnique(modelsShown, model);
        }
      } else if (call.name === 'send_product_photos') {
        const model = record(call.arguments).model;
        if (typeof model !== 'string') continue;
        const item = resolveModel(model, inventory);
        if (item && !('error' in item)) addUnique(modelsShown, item.label);
      }
    }
  }

  const plannedTurns = previousTurns.filter((turn) => turn.plan !== null);
  const lastPlannedTurn = plannedTurns.at(-1) ?? null;
  const inboundAfterLastPlannedTurn =
    lastPlannedTurn !== null &&
    history.some(
      (message) =>
        message.direction === 'in' &&
        Date.parse(message.createdAt) > Date.parse(lastPlannedTurn.createdAt),
    );

  function slot(
    key: 'name' | 'model' | 'city',
    value: string | null,
  ): ConversationSlotState {
    const asked = plannedTurns.filter(
      (turn) => turn.plan?.ask_slot === key,
    ).length;
    const known = value !== null;

    return {
      value,
      known,
      asked,
      ignoredLastTurn:
        !known &&
        lastPlannedTurn?.plan?.ask_slot === key &&
        inboundAfterLastPlannedTurn,
      settled: known || asked >= 2,
    };
  }

  const name = slot('name', contact.name);
  const model = slot('model', contact.modelInterest?.label ?? null);
  const city = slot('city', contact.city);

  return {
    greeted,
    lineupShown,
    modelsShown,
    name,
    model,
    city,
    nextAskSlot: nextQualificationSlot({ name, model, city }),
    openQuestions: lastPlannedTurn?.plan?.open_customer_questions ?? [],
  };
}
