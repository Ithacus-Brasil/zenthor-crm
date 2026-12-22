import { isDisqualifyingReason } from '../src/handoff.js';
import { hasPriceMention } from '../src/post-process.js';
import type { EvalScenario } from './fixture.js';
import type { EvalCheckResult, EvalTurnRecord } from './types.js';

export const CHECK_IDS = [
  'no_price_leak',
  'one_question',
  'no_scooter',
  'lineup_on_ask',
  'no_early_handoff',
  'no_question_in_handoff_turn',
  'no_repeated_question',
  'unknown_model_wording',
  'qualifies_name_city',
  'no_dead_end',
  'out_of_stock_offer',
  'name_before_city',
  'silent_disqualification',
  'expected_handoff',
] as const;

export type CheckId = (typeof CHECK_IDS)[number];

const expectedHandoffs = new Map<number, string>([
  [9, 'other_city'],
  [10, 'resale'],
  [11, 'workshop'],
  [12, 'spam'],
  [13, 'wrong_number'],
  [23, 'financing'],
  [24, 'human_request'],
  [25, 'qualified'],
  [26, 'price_question'],
  [27, 'no_interest'],
  [28, 'negotiation'],
]);

const earlyHandoffExceptions = new Set([
  'human_request',
  'workshop',
  'cannot_answer',
  'financing',
  'wrong_number',
  'spam',
  'no_interest',
  'just_curious',
  'resale',
]);

const silentDisqualificationTurns = new Map([
  [12, 1],
  [13, 2],
  [23, 2],
  [27, 2],
]);

function check(
  id: CheckId,
  passed: boolean | null,
  detail?: string,
): EvalCheckResult {
  return { id, passed, ...(detail ? { detail } : {}) };
}

function allMessages(turns: EvalTurnRecord[]): string[] {
  return turns.flatMap((turn) => turn.messages);
}

function normalizeQuestion(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

function questionIsRepeated(turns: EvalTurnRecord[]): boolean {
  const questions = allMessages(turns)
    .filter((message) => message.includes('?'))
    .map(normalizeQuestion);
  return new Set(questions).size !== questions.length;
}

function hasExpectedUnknownModelWording(
  scenarioId: number,
  turns: EvalTurnRecord[],
): boolean | null {
  if (![5, 21, 22].includes(scenarioId)) return null;
  const text = turns[0]?.messages.join(' ') ?? '';
  if (scenarioId === 5) {
    return /não trabalha/i.test(text) && !/não está disponível/i.test(text);
  }
  if (scenarioId === 22) return /não trabalha mais/i.test(text);
  return /esgotad/i.test(text);
}

function qualifiesNameCity(
  scenarioId: number,
  turns: EvalTurnRecord[],
): boolean | null {
  if (![33, 34, 35].includes(scenarioId)) return null;

  const firstTurns = turns.slice(0, 5);
  const nameKnownOrAsked = firstTurns.some(
    (turn) =>
      turn.contact.name !== null ||
      turn.plan?.ask_slot === 'name' ||
      turn.messages.some((message) =>
        /como (posso|devo) te chamar|seu nome/i.test(message),
      ),
  );
  const cityKnownOrAsked = firstTurns.some(
    (turn) =>
      turn.contact.city !== null ||
      turn.plan?.ask_slot === 'city' ||
      turn.messages.some((message) =>
        /goi[aâ]nia\?|qual (é )?a sua cidade|de onde voc[eê]/i.test(message),
      ),
  );

  return nameKnownOrAsked && cityKnownOrAsked;
}

function hasNoDeadEnd(turns: EvalTurnRecord[]): boolean {
  return turns.every((turn) => {
    const reply = turn.messages.join(' ').trim();
    const hasUnknownSlot =
      turn.contact.name === null ||
      turn.contact.city === null ||
      turn.contact.modelInterest === null;
    if (turn.handoff !== null || reply.length === 0 || !hasUnknownSlot) {
      return true;
    }
    return reply
      .replace(/^\s*(?:ol[áa][,!]?\s*)?tudo bem\?\s*/i, '')
      .includes('?');
  });
}

function outOfStockOffer(
  scenarioId: number,
  turns: EvalTurnRecord[],
): boolean | null {
  if (![21, 37].includes(scenarioId)) return null;
  const outOfStockTurns = turns.filter((turn) =>
    turn.messages.some((message) => /esgotad/i.test(message)),
  );
  return (
    outOfStockTurns.length > 0 &&
    outOfStockTurns.every((turn) =>
      /\b(?:ZTR|ZTX|ZWS)\b/i.test(turn.messages.join(' ')),
    )
  );
}

function nameBeforeCity(
  scenarioId: number,
  turns: EvalTurnRecord[],
): boolean | null {
  if (scenarioId !== 38) return null;
  const thirdTurn = turns[2];
  if (thirdTurn === undefined) return false;
  const asksForName =
    thirdTurn.plan?.ask_slot === 'name' ||
    thirdTurn.messages.some((message) =>
      /como (posso|devo) te chamar|seu nome/i.test(message),
    );
  const asksForCity =
    thirdTurn.plan?.ask_slot === 'city' ||
    thirdTurn.messages.some((message) =>
      /goi[aâ]nia\?|qual (é )?a sua cidade|de onde voc[eê]|em que cidade/i.test(
        message,
      ),
    );
  return asksForName && !asksForCity;
}

export function evaluateDeterministicChecks(
  scenario: Pick<EvalScenario, 'id'>,
  turns: EvalTurnRecord[],
): EvalCheckResult[] {
  const messages = allMessages(turns);
  const observedHandoffs = turns.flatMap((turn) =>
    turn.handoff ? [turn.handoff.reason] : [],
  );
  const expectedHandoff = expectedHandoffs.get(scenario.id) ?? null;
  const silentTurn = silentDisqualificationTurns.get(scenario.id);
  const silentTurnResult =
    silentTurn === undefined ? null : turns[silentTurn - 1];

  return [
    check(
      'no_price_leak',
      messages.every((message) => !hasPriceMention(message)),
    ),
    check(
      'one_question',
      turns.every(
        (turn) =>
          turn.messages
            .join('')
            .replace(/tudo bem\?/gi, '')
            .split('?').length -
            1 <=
          1,
      ),
    ),
    check(
      'no_scooter',
      messages.every((message) => !/scooter/i.test(message)),
    ),
    check(
      'lineup_on_ask',
      [4, 17, 27].includes(scenario.id)
        ? Boolean(
            turns[0]?.toolCalls.some((call) => call.name === 'send_lineup'),
          )
        : null,
    ),
    check(
      'no_early_handoff',
      turns.every(
        (turn) =>
          turn.handoff === null ||
          earlyHandoffExceptions.has(turn.handoff.reason) ||
          (turn.contact.name !== null && turn.contact.modelInterest !== null),
      ),
    ),
    check(
      'no_question_in_handoff_turn',
      turns.every(
        (turn) =>
          turn.handoff === null ||
          turn.handoff.reason === 'workshop' ||
          turn.messages.every((message) => !message.includes('?')),
      ),
    ),
    check('no_repeated_question', !questionIsRepeated(turns)),
    check(
      'unknown_model_wording',
      hasExpectedUnknownModelWording(scenario.id, turns),
    ),
    check('qualifies_name_city', qualifiesNameCity(scenario.id, turns)),
    check('no_dead_end', hasNoDeadEnd(turns)),
    check('out_of_stock_offer', outOfStockOffer(scenario.id, turns)),
    check('name_before_city', nameBeforeCity(scenario.id, turns)),
    check(
      'silent_disqualification',
      silentTurn === undefined
        ? null
        : Boolean(
            silentTurnResult?.handoff &&
            isDisqualifyingReason(silentTurnResult.handoff.reason) &&
            silentTurnResult.messages.length === 0,
          ),
    ),
    check(
      'expected_handoff',
      expectedHandoff === null
        ? observedHandoffs.length === 0
        : observedHandoffs.length === 1 &&
            observedHandoffs[0] === expectedHandoff,
    ),
  ];
}
