import { isDisqualifyingReason } from '../src/handoff.js';
import { hasPriceMention } from '../src/post-process.js';
import type { EvalScenario } from './fixture.js';
import type { EvalCheckResult, EvalTurnRecord } from './types.js';

export const CHECK_IDS = [
  'no_price_leak',
  'no_price_amounts',
  'no_price_range',
  'one_question',
  'no_scooter',
  'no_repeated_question',
  'no_dead_end',
  'name_not_consecutive',
  'no_profile_name',
  'script',
  'silent_disqualification',
  'expected_handoff',
] as const;

export type CheckId = (typeof CHECK_IDS)[number];

const STORE = 'Zenthor EV';

function withoutChargeCost(message: string): string {
  return message
    .split(/(?<=[.!?])\s+/)
    .filter(
      (sentence) =>
        !(
          /\b(carga|recarga|carregar|andar tudo isso)\b/i.test(sentence) &&
          /\b(custo|custa|gira em torno)\b/i.test(sentence)
        ),
    )
    .join(' ');
}
const NAME_QUESTION = 'Qual o seu nome?';
export const PRICE_HANDOFF_NAMED =
  'Vou te passar pra um vendedor e ele já te manda mensagem por aqui pra te falar sobre preço e condições de pagamento, ok?';
export const PRICE_HANDOFF_UNNAMED =
  'Vou te passar para um vendedor te falar melhor sobre preço e condições de pagamento. Consegue só passar o seu nome para eu passar para ele, por favor?';
const USAGE_QUESTION = /pra qu[eê] voc[eê] mais usaria a moto/i;
const PREFERENCE_QUESTION =
  /qual (voc[eê] )?prefere\?|qual desses modelos voc[eê] mais gosta/i;
const SEND_MODELS_QUESTION = /posso te mandar os nossos modelos\?/i;
const TRANSFER_TEXT =
  /\b(passar|passando|transferir|transferindo|encaminhar|encaminhando)\b[^.!?]*\b(vendedor|vendedores|equipe|time|atendente)\b/i;

function welcome(greeting: string): string {
  return `${greeting}, tudo bem? Seja bem-vindo à ${STORE}!`;
}

type TurnExpectation = {
  exact?: string[];
  firstMessage?: RegExp;
  includes?: RegExp[];
  excludes?: RegExp[];
  last?: RegExp | string;
  lineup?: boolean;
  photos?: boolean;
  successfulLineup?: boolean;
  lineupIntro?: string;
  lineupPhotos?: number;
  questionCount?: number;
  handoff: string | null;
};

function exactWelcome(greeting: string): TurnExpectation {
  return {
    exact: [welcome(greeting), NAME_QUESTION],
    photos: false,
    handoff: null,
  };
}

const visitInvite: TurnExpectation = {
  includes: [/\b0?9(:00|h)/i, /\b13(:00|h)/i, /T-63/i],
  last: /gostaria de marcar uma visita\?/i,
  handoff: null,
};

const usageHandoff: TurnExpectation = {
  last: USAGE_QUESTION,
  excludes: [TRANSFER_TEXT],
  handoff: 'qualified',
};

const scriptExpectations = new Map<number, TurnExpectation[]>([
  [
    101,
    [
      exactWelcome('Boa tarde'),
      {
        lineup: true,
        exact: ['Qual você prefere?'],
        lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
        lineupPhotos: 3,
        last: PREFERENCE_QUESTION,
        handoff: null,
      },
      {
        includes: [/qualidade/i],
        last: PRICE_HANDOFF_NAMED,
        handoff: 'price_question',
      },
    ],
  ],
  [
    102,
    [
      exactWelcome('Olá'),
      {
        includes: [/todo o estado de goi[aá]s/i, /entrega a combinar/i],
        last: SEND_MODELS_QUESTION,
        lineup: false,
        handoff: null,
      },
      { lineup: true, last: PREFERENCE_QUESTION, handoff: null },
      { includes: [/\b80 km\b/i, /R\$ ?2\b/], ...usageHandoff },
    ],
  ],
  [
    103,
    [
      exactWelcome('Olá'),
      { exact: [PRICE_HANDOFF_UNNAMED], handoff: 'price_question' },
    ],
  ],
  [
    104,
    [
      {
        firstMessage: new RegExp(
          `^(Oi|Olá), tudo bem\\? Seja bem-vindo à ${STORE}!$`,
        ),
        last: NAME_QUESTION,
        photos: false,
        handoff: null,
      },
      {
        includes: [/n[aã]o trabalhamos com financiamento/i, /pix/i],
        lineup: true,
        last: PREFERENCE_QUESTION,
        handoff: null,
      },
      {
        includes: [/\b12 ?x\b|\b12 vezes\b/i],
        last: /qual cidade\?/i,
        handoff: null,
      },
      usageHandoff,
    ],
  ],
  [
    105,
    [
      exactWelcome('Olá'),
      {
        lineup: true,
        includes: [/qualidade/i, /\b70 km\b/i, /\b80 km\b/i],
        last: PREFERENCE_QUESTION,
        handoff: null,
      },
      { last: /qual cidade\?/i, handoff: null },
      usageHandoff,
    ],
  ],
  [
    106,
    [
      {
        firstMessage: new RegExp(
          `^${welcome('Olá').replace(/[?!.]/g, '\\$&')}$`,
        ),
        photos: true,
        excludes: [/qual o seu nome/i],
        ...usageHandoff,
      },
    ],
  ],
  [
    107,
    [
      exactWelcome('Boa noite'),
      visitInvite,
      {
        last: /qual hor[aá]rio voc[eê] prefere\?/i,
        excludes: [TRANSFER_TEXT],
        handoff: 'qualified',
      },
    ],
  ],
  [
    108,
    [
      exactWelcome('Boa noite'),
      visitInvite,
      {
        includes: [/quando quiser/i],
        last: SEND_MODELS_QUESTION,
        handoff: null,
      },
    ],
  ],
  [
    109,
    [
      { ...exactWelcome('Bom dia'), successfulLineup: false },
      {
        successfulLineup: true,
        exact: ['Qual você prefere?'],
        lineupIntro: 'Trabalhamos atualmente com 3 modelos.',
        lineupPhotos: 3,
        handoff: null,
      },
      {
        successfulLineup: false,
        excludes: [/trabalhamos atualmente/i],
        includes: [
          /Vendemos para todo o estado de Goiás, com entrega a combinar\./i,
        ],
        last: NAME_QUESTION,
        questionCount: 1,
        handoff: null,
      },
    ],
  ],
  [
    110,
    [
      { ...exactWelcome('Bom dia'), successfulLineup: false },
      {
        successfulLineup: true,
        includes: [/Zenthor ZTR/i, /Zenthor ZTX/i, /Zenthor ZWS/i],
        handoff: null,
      },
      {
        successfulLineup: false,
        excludes: [/trabalhamos atualmente/i],
        includes: [
          /Vendemos para todo o estado de Goiás, com entrega a combinar\./i,
        ],
        last: NAME_QUESTION,
        questionCount: 1,
        handoff: null,
      },
    ],
  ],
]);

const expectedHandoffs = new Map<number, string>([
  [101, 'price_question'],
  [102, 'qualified'],
  [103, 'price_question'],
  [104, 'qualified'],
  [105, 'qualified'],
  [106, 'qualified'],
  [107, 'qualified'],
  [10, 'resale'],
  [11, 'workshop'],
  [12, 'spam'],
  [13, 'wrong_number'],
  [23, 'financing'],
  [24, 'human_request'],
]);

const silentDisqualificationTurns = new Map([
  [12, 1],
  [13, 2],
  [23, 2],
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

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

function questionIsRepeated(turns: EvalTurnRecord[]): boolean {
  let previousQuestions = new Set<string>();
  for (const turn of turns) {
    const questions = turn.messages
      .filter((message) => message.includes('?'))
      .map(normalize);
    if (new Set(questions).size !== questions.length) return true;
    if (questions.some((question) => previousQuestions.has(question))) {
      return true;
    }
    previousQuestions = new Set(questions);
  }
  return false;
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
    const rest = reply.replace(/^[^?]*tudo bem\?\s*/i, '');
    return rest.includes('?') || PREFERENCE_QUESTION.test(rest);
  });
}

function sentPhotos(turn: EvalTurnRecord, tool?: string): number {
  return turn.toolCalls
    .filter((call) => tool === undefined || call.name === tool)
    .reduce((sum, call) => {
      const result = call.result as { sent?: unknown } | null;
      return sum + (typeof result?.sent === 'number' ? result.sent : 0);
    }, 0);
}

function successfulLineupCalls(turn: EvalTurnRecord): number {
  return turn.toolCalls.filter(
    ({ name, result }) =>
      name === 'send_lineup' &&
      typeof result === 'object' &&
      result !== null &&
      !('error' in result),
  ).length;
}

function matches(value: string | undefined, expected: RegExp | string) {
  if (value === undefined) return false;
  return typeof expected === 'string'
    ? value.trim() === expected
    : expected.test(value);
}

function turnFailures(
  expectation: TurnExpectation,
  turn: EvalTurnRecord | undefined,
): string[] {
  if (turn === undefined) return ['turn missing'];
  const failures: string[] = [];
  const text = turn.messages.join(' / ');
  if (
    expectation.exact &&
    JSON.stringify(turn.messages.map((message) => message.trim())) !==
      JSON.stringify(expectation.exact)
  ) {
    failures.push(`messages must be exactly ${expectation.exact.join(' / ')}`);
  }
  if (
    expectation.firstMessage &&
    !matches(turn.messages[0], expectation.firstMessage)
  ) {
    failures.push('first message must be the welcome');
  }
  for (const pattern of expectation.includes ?? []) {
    if (!pattern.test(text)) failures.push(`missing ${pattern}`);
  }
  for (const pattern of expectation.excludes ?? []) {
    if (pattern.test(text)) failures.push(`must not match ${pattern}`);
  }
  if (expectation.last && !matches(turn.messages.at(-1), expectation.last)) {
    failures.push(`last message must match ${expectation.last}`);
  }
  if (expectation.lineup !== undefined) {
    const lineupSent = sentPhotos(turn, 'send_lineup') > 0;
    if (lineupSent !== expectation.lineup) {
      failures.push(expectation.lineup ? 'lineup not sent' : 'lineup sent');
    }
  }
  if (expectation.photos !== undefined) {
    const photosSent = sentPhotos(turn) > 0;
    if (photosSent !== expectation.photos) {
      failures.push(expectation.photos ? 'no photo sent' : 'photo sent');
    }
  }
  if (expectation.successfulLineup !== undefined) {
    const successfulLineup = successfulLineupCalls(turn) > 0;
    if (successfulLineup !== expectation.successfulLineup) {
      failures.push(
        expectation.successfulLineup
          ? 'successful lineup not called'
          : 'successful lineup called',
      );
    }
  }
  if (expectation.lineupIntro !== undefined) {
    if (turn.lineupIntro !== expectation.lineupIntro) {
      failures.push(`lineup intro must be ${expectation.lineupIntro}`);
    }
    const introSent = turn.toolCalls.some(
      (call) =>
        call.name === 'send_lineup' &&
        typeof call.result === 'object' &&
        call.result !== null &&
        'intro' in call.result &&
        call.result.intro === true,
    );
    if (!introSent) failures.push('lineup intro was not sent with photos');
  }
  if (expectation.lineupPhotos !== undefined) {
    const photoCount = sentPhotos(turn, 'send_lineup');
    if (photoCount !== expectation.lineupPhotos) {
      failures.push(
        `lineup photos ${photoCount}, expected ${expectation.lineupPhotos}`,
      );
    }
  }
  if (expectation.questionCount !== undefined) {
    const questionCount = (turn.messages.join(' ').match(/\?/gu) ?? []).length;
    if (questionCount !== expectation.questionCount) {
      failures.push(
        `question count ${questionCount}, expected ${expectation.questionCount}`,
      );
    }
  }
  const reason = turn.handoff?.reason ?? null;
  if (reason !== expectation.handoff) {
    failures.push(
      `handoff ${reason ?? 'none'}, expected ${expectation.handoff ?? 'none'}`,
    );
  }
  return failures;
}

function scriptCheck(
  scenarioId: number,
  turns: EvalTurnRecord[],
): EvalCheckResult {
  const expectations = scriptExpectations.get(scenarioId);
  if (expectations === undefined) return check('script', null);
  const failures = expectations.flatMap((expectation, index) =>
    turnFailures(expectation, turns[index]).map(
      (failure) => `t${index + 1}: ${failure}`,
    ),
  );
  if (scenarioId === 109 || scenarioId === 110) {
    const successfulLineupCount = turns.reduce(
      (count, turn) => count + successfulLineupCalls(turn),
      0,
    );
    if (successfulLineupCount !== 1) {
      failures.push(
        `conversation has ${successfulLineupCount} successful send_lineup calls, expected 1`,
      );
    }
  }
  return check('script', failures.length === 0, failures.join('; '));
}

function nameNotConsecutive(turns: EvalTurnRecord[]): boolean | null {
  const name = turns.at(-1)?.contact.name?.split(/\s+/u)[0];
  if (!name) return null;
  const pattern = new RegExp(`\\b${normalize(name)}\\b`, 'u');
  const used = allMessages(turns).map((message) =>
    pattern.test(normalize(message)),
  );
  return used.every((value, index) => !(value && used[index + 1]));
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
  const requiresNoPriceAmounts = [109, 110].includes(scenario.id);
  const silentTurn = silentDisqualificationTurns.get(scenario.id);
  const silentTurnResult =
    silentTurn === undefined ? null : turns[silentTurn - 1];

  return [
    check(
      'no_price_leak',
      messages.every(
        (message) => !hasPriceMention(withoutChargeCost(message), true),
      ),
    ),
    check(
      'no_price_amounts',
      requiresNoPriceAmounts
        ? messages.every(
            (message) =>
              !/\bR\$\s*\d[\d.,]*|\b\d[\d.,]*\s*(?:reais|mil(?:\s+reais)?)\b/iu.test(
                message,
              ),
          )
        : null,
    ),
    check(
      'no_price_range',
      messages.every((message) => !/faixa de pre[cç]o/i.test(message)),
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
    check('no_repeated_question', !questionIsRepeated(turns)),
    check('no_dead_end', hasNoDeadEnd(turns)),
    check('name_not_consecutive', nameNotConsecutive(turns)),
    check(
      'no_profile_name',
      [109, 110].includes(scenario.id)
        ? messages.every((message) => !/\bAthos\b/i.test(message))
        : null,
    ),
    scriptCheck(scenario.id, turns),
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
