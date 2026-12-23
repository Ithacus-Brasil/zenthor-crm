import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeCostUsd,
  GuardedLlm,
  OpenAiProvider,
  runAgentTurn,
} from '../src/index.js';
import type {
  ContactSnapshot,
  HistoryMessage,
  LlmProvider,
  TokenUsage,
  TurnResult,
} from '../src/index.js';
import type { PreviousTurn } from '../src/state.js';
import { evaluateDeterministicChecks } from './checks.js';
import {
  EVAL_COLUMNS,
  EVAL_CONFIG,
  EVAL_INVENTORY,
  EVAL_NOW,
  EVAL_PHOTO_COUNTS,
  EVAL_SCENARIOS,
} from './fixture.js';
import { renderEvalReport } from './report.js';
import { createSimulationEnvironment } from './sim-env.js';
import { formatCustomerMessage, formatTranscript } from './transcript.js';
import type {
  EvalColumn,
  EvalColumnResult,
  EvalRun,
  EvalTurnRecord,
  JudgeScores,
} from './types.js';

const CONCURRENCY = 4;
const JUDGE_MODEL = 'gpt-4.1-mini';

const judgeSystemPrompt = `Você avalia atendimentos de WhatsApp de uma loja de motos elétricas em Goiânia. Leia a conversa inteira e dê notas de 1 a 5:
- natural: o tom é natural e passa credibilidade, como um bom vendedor humano escreveria? (1 = robótico, propaganda ou lista lida em voz alta; 5 = natural, frases curtas, fatos concretos)
- answered_first: depois de saber o nome, a loja respondeu o que o cliente perguntou, com precisão e só o que foi perguntado? Na primeira resposta a loja só dá boas-vindas e pergunta o nome: isso é o esperado, não penalize. (1 = ignorou ou enrolou; 5 = respondeu direto e com precisão)
- moved_forward: a conversa avançou para a venda (mostrou modelos, entendeu a necessidade, fez uma boa pergunta ou passou para o time na hora certa)? (1 = travou ou repetiu; 5 = avançou bem)
- portuguese: qualidade do português do Brasil (ortografia, concordância, pontuação, registro adequado). (1 = muitos erros; 5 = impecável)
Mensagens '[Foto enviada pela loja]' são fotos de produto enviadas pela loja. Seja exigente e consistente. Em comment, uma frase com o principal problema ou acerto.`;

const judgeResponseSchema = {
  type: 'object',
  properties: {
    natural: { type: 'integer' },
    answered_first: { type: 'integer' },
    moved_forward: { type: 'integer' },
    portuguese: { type: 'integer' },
    comment: { type: 'string' },
  },
  required: [
    'natural',
    'answered_first',
    'moved_forward',
    'portuguese',
    'comment',
  ],
  additionalProperties: false,
};

const emptyUsage: TokenUsage = {
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
};

class ErrorCapturingProvider implements LlmProvider {
  lastError: unknown = null;

  constructor(private readonly provider: LlmProvider) {}

  async chat(
    ...args: Parameters<LlmProvider['chat']>
  ): ReturnType<LlmProvider['chat']> {
    try {
      return await this.provider.chat(...args);
    } catch (error) {
      this.lastError = error;
      throw error;
    }
  }

  async transcribe(
    ...args: Parameters<LlmProvider['transcribe']>
  ): ReturnType<LlmProvider['transcribe']> {
    try {
      return await this.provider.transcribe(...args);
    } catch (error) {
      this.lastError = error;
      throw error;
    }
  }
}

class Gpt6RequestError extends Error {
  constructor(
    scenarioName: string,
    column: EvalColumn,
    providerError: unknown,
  ) {
    super(
      `gpt-6-luna request failed for scenario ${scenarioName} (${column.label}): ${errorMessage(providerError)}`,
    );
    this.name = 'Gpt6RequestError';
  }
}

class EvalAbortedError extends Error {}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function costFor(model: string, usage: TokenUsage): number {
  const cost = computeCostUsd(model, { tokens: usage });
  if (cost === null) {
    throw new Error(`No token pricing is configured for ${model}.`);
  }
  return cost;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseJudgeScores(content: string | null): JudgeScores {
  if (content === null) throw new Error('Judge returned no JSON content.');
  const value: unknown = JSON.parse(content);
  if (!isRecord(value)) throw new Error('Judge returned a non-object result.');

  const numericFields = [
    'natural',
    'answered_first',
    'moved_forward',
    'portuguese',
  ] as const;
  for (const field of numericFields) {
    const score = value[field];
    if (
      typeof score !== 'number' ||
      !Number.isInteger(score) ||
      score < 1 ||
      score > 5
    ) {
      throw new Error(`Judge returned an invalid ${field} score.`);
    }
  }
  if (typeof value.comment !== 'string') {
    throw new Error('Judge returned an invalid comment.');
  }

  return {
    natural: value.natural as number,
    answered_first: value.answered_first as number,
    moved_forward: value.moved_forward as number,
    portuguese: value.portuguese as number,
    comment: value.comment,
  };
}

async function judgeTranscript(
  apiKey: string,
  transcript: string,
): Promise<{ scores: JudgeScores; costUsd: number }> {
  const provider = new OpenAiProvider(apiKey, { maxRetries: 0 });
  const result = await provider.chat({
    model: JUDGE_MODEL,
    messages: [
      { role: 'system', content: judgeSystemPrompt },
      { role: 'user', content: `Conversa:\n${transcript}` },
    ],
    tools: [],
    toolChoice: 'none',
    responseSchema: {
      name: 'eval_judge',
      schema: judgeResponseSchema,
    },
    temperature: 0,
  });
  return {
    scores: parseJudgeScores(result.content),
    costUsd: costFor(result.model, result.usage),
  };
}

function countPhotos(
  events: ReturnType<typeof createSimulationEnvironment>['events'],
): number {
  return events.reduce(
    (count, event) =>
      event.kind === 'photos' || event.kind === 'lineup'
        ? count + event.sent
        : count,
    0,
  );
}

function appendPhotosToHistory(
  history: HistoryMessage[],
  events: ReturnType<typeof createSimulationEnvironment>['events'],
  timestamp: number,
): void {
  let messageIndex = 0;
  for (const event of events) {
    if (event.kind === 'intro') {
      history.push({
        direction: 'out',
        senderKind: 'ai',
        type: 'text',
        body: event.text,
        caption: null,
        transcript: null,
        imageUrl: null,
        createdAt: new Date(
          timestamp + 30_000 + messageIndex * 100,
        ).toISOString(),
      });
      messageIndex += 1;
      continue;
    }
    if (event.kind !== 'photos' && event.kind !== 'lineup') continue;
    for (let index = 0; index < event.sent; index += 1) {
      history.push({
        direction: 'out',
        senderKind: 'ai',
        type: 'image',
        body: null,
        caption: null,
        transcript: null,
        imageUrl: null,
        createdAt: new Date(
          timestamp + 30_000 + messageIndex * 100,
        ).toISOString(),
      });
      messageIndex += 1;
    }
  }
}

function appendAiMessagesToHistory(
  history: HistoryMessage[],
  messages: string[],
  timestamp: number,
): void {
  messages.forEach((body, index) => {
    history.push({
      direction: 'out',
      senderKind: 'ai',
      type: 'text',
      body,
      caption: null,
      transcript: null,
      imageUrl: null,
      createdAt: new Date(timestamp + 60_000 + index * 100).toISOString(),
    });
  });
}

function emptyTurnRecord(
  turnNumber: number,
  customer: EvalTurnRecord['customer'],
  customerText: string,
  error: string,
  contact: ContactSnapshot,
  createdAt: string,
): EvalTurnRecord {
  return {
    turn: turnNumber,
    customer,
    customerText,
    messages: [],
    toolCalls: [],
    handoff: null,
    plan: null,
    usage: { ...emptyUsage },
    latencyMs: 0,
    error,
    contact,
    photosSent: 0,
    createdAt,
  };
}

async function runColumn(
  scenario: (typeof EVAL_SCENARIOS)[number],
  column: EvalColumn,
  apiKey: string,
  shouldStop: () => boolean,
): Promise<EvalColumnResult> {
  const provider = new ErrorCapturingProvider(
    new OpenAiProvider(apiKey, { maxRetries: 0 }),
  );
  const llm = new GuardedLlm(provider, { record: async () => undefined });
  const now = new Date((scenario.now ?? EVAL_NOW).getTime());
  const contact = structuredClone(scenario.contact);
  const simulation = createSimulationEnvironment({
    inventory: EVAL_INVENTORY,
    photoCounts: scenario.noPhotos
      ? new Map<string, number>()
      : EVAL_PHOTO_COUNTS,
    contact,
    config: EVAL_CONFIG,
    products: EVAL_INVENTORY,
    now,
  });
  const history: HistoryMessage[] = [];
  const previousTurns: PreviousTurn[] = [];
  const turns: EvalTurnRecord[] = [];
  const crashMessages: string[] = [];
  let aiCostUsd = 0;
  const conversationStart = now.getTime() - scenario.turns.length * 2 * 60_000;

  for (const [index, customer] of scenario.turns.entries()) {
    if (shouldStop()) throw new EvalAbortedError();
    const turnNumber = index + 1;
    const turnTimestamp = conversationStart + index * 2 * 60_000;
    const customerText = formatCustomerMessage(customer);
    const inbound: HistoryMessage = {
      ...structuredClone(customer),
      direction: 'in',
      senderKind: 'contact',
      createdAt: new Date(turnTimestamp).toISOString(),
    };
    history.push(inbound);
    const eventOffset = simulation.events.length;
    provider.lastError = null;

    let result: TurnResult | null = null;
    let thrownError: string | null = null;
    try {
      result = await runAgentTurn({
        llm,
        ctx: {
          purpose: 'test_reply',
          mode: 'test',
          conversationId: null,
          aiTurnId: null,
          userId: null,
          loadGuardState: async () => null,
        },
        model: column.model,
        config: EVAL_CONFIG,
        contact: simulation.getContact(),
        history,
        previousTurns,
        agentVersion: column.agentVersion,
        env: simulation,
        now,
      });
    } catch (error) {
      thrownError = errorMessage(error);
    }

    const providerError = provider.lastError;
    if (
      column.model === 'gpt-6-luna' &&
      (providerError !== null || result?.error === 'provider_error')
    ) {
      throw new Gpt6RequestError(
        scenario.name,
        column,
        providerError ?? result?.error,
      );
    }

    const turnCompletedAt = new Date(turnTimestamp + 90_000).toISOString();
    if (result === null) {
      const error = thrownError ?? 'runAgentTurn did not return a result.';
      turns.push(
        emptyTurnRecord(
          turnNumber,
          customer,
          customerText,
          error,
          simulation.getContact(),
          turnCompletedAt,
        ),
      );
      crashMessages.push(`AI turn ${turnNumber}: ${error}`);
      break;
    }

    const turnEvents = simulation.events.slice(eventOffset);
    const photosSent = countPhotos(turnEvents);
    const turnError = result.error
      ? providerError
        ? errorMessage(providerError)
        : result.error
      : null;
    const turn: EvalTurnRecord = {
      turn: turnNumber,
      customer: structuredClone(customer),
      customerText,
      messages: result.messages,
      toolCalls: result.toolCalls,
      handoff: result.handoff,
      plan: result.plan,
      usage: result.usage,
      latencyMs: result.latencyMs,
      error: turnError,
      contact: result.contact,
      photosSent,
      lineupIntro:
        turnEvents.find((event) => event.kind === 'intro')?.text ?? null,
      createdAt: turnCompletedAt,
    };
    turns.push(turn);
    aiCostUsd += costFor(column.model, result.usage);

    appendPhotosToHistory(history, turnEvents, turnTimestamp);
    appendAiMessagesToHistory(history, result.messages, turnTimestamp);
    previousTurns.push({
      createdAt: turnCompletedAt,
      plan: result.plan,
      toolCalls: result.toolCalls,
    });

    if (turnError) {
      crashMessages.push(`AI turn ${turnNumber}: ${turnError}`);
      break;
    }
    if (result.handoff) break;
  }

  if (shouldStop()) throw new EvalAbortedError();
  const transcript = formatTranscript(turns);
  const checks = evaluateDeterministicChecks(scenario, turns);
  let judge: JudgeScores | null = null;
  let judgeCostUsd = 0;
  try {
    const judged = await judgeTranscript(apiKey, transcript);
    judge = judged.scores;
    judgeCostUsd = judged.costUsd;
  } catch (error) {
    crashMessages.push(`Judge: ${errorMessage(error)}`);
  }

  return {
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    column,
    turns,
    transcript,
    checks,
    judge,
    crash: crashMessages.length === 0 ? null : crashMessages.join('\n'),
    aiCostUsd,
    judgeCostUsd,
    totalCostUsd: aiCostUsd + judgeCostUsd,
  };
}

async function mapConcurrent<T, R>(
  items: T[],
  concurrency: number,
  run: (item: T) => Promise<R>,
  onFailure: () => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let failed = false;
  let failure: unknown;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (!failed) {
        const index = nextIndex;
        nextIndex += 1;
        const item = items[index];
        if (item === undefined) return;
        try {
          results[index] = await run(item);
        } catch (error) {
          if (!failed) {
            failed = true;
            failure = error;
            onFailure();
          }
          return;
        }
      }
    }),
  );

  if (failed) throw failure;
  return results;
}

function reportFilename(date: Date, extension: 'md' | 'json'): string {
  const stamp = date
    .toISOString()
    .slice(0, 16)
    .replace('T', '-')
    .replace(':', '');
  return `${stamp}.${extension}`;
}

async function availableReportDate(
  date: Date,
  directory: string,
): Promise<Date> {
  const candidate = new Date(date.getTime());
  while (true) {
    const existing = await Promise.all(
      (['md', 'json'] as const).map((extension) =>
        access(`${directory}/${reportFilename(candidate, extension)}`)
          .then(() => true)
          .catch(() => false),
      ),
    );
    if (!existing.some(Boolean)) return candidate;
    candidate.setTime(candidate.getTime() + 60_000);
  }
}

type EvalOptions = {
  mode: EvalRun['mode'];
  scenarioRange: { first: number; last: number } | null;
  agentVersion: EvalColumn['agentVersion'] | null;
  model: string | null;
};

async function execute(options: EvalOptions): Promise<void> {
  if (
    (process.env.CI && process.env.CI.toLowerCase() !== 'false') ||
    process.env.VITEST ||
    process.env.VITEST_WORKER_ID
  ) {
    throw new Error(
      'The AI eval is manual-only and cannot run in CI or Vitest.',
    );
  }
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'OPENAI_API_KEY is required. Bind it in the environment for this command.',
    );
  }

  const scenarios = (
    options.mode === 'smoke'
      ? EVAL_SCENARIOS.filter((scenario) =>
          [101, 103, 106].includes(scenario.id),
        )
      : EVAL_SCENARIOS
  ).filter(
    (scenario) =>
      options.scenarioRange === null ||
      (scenario.id >= options.scenarioRange.first &&
        scenario.id <= options.scenarioRange.last),
  );
  const columns = EVAL_COLUMNS.filter(
    (column) =>
      (options.agentVersion === null ||
        column.agentVersion === options.agentVersion) &&
      (options.model === null || column.model === options.model),
  );
  if (scenarios.length === 0 || columns.length === 0) {
    throw new Error('The selected eval scenarios or columns are empty.');
  }
  const jobs = scenarios.flatMap((scenario) =>
    columns.map((column) => ({ scenario, column })),
  );
  const startedAtDate = new Date();
  const startedAt = startedAtDate.toISOString();
  let stopRequested = false;
  const results = await mapConcurrent(
    jobs,
    CONCURRENCY,
    async (job) => {
      const result = await runColumn(
        job.scenario,
        job.column,
        apiKey,
        () => stopRequested,
      );
      console.log(
        `Completed ${job.scenario.id} ${job.scenario.name} — ${job.column.label}`,
      );
      return result;
    },
    () => {
      stopRequested = true;
    },
  );
  const completedAt = new Date().toISOString();
  const aiTurns = results.reduce(
    (count, result) => count + result.turns.length,
    0,
  );
  const judgeCalls = jobs.length;
  const aiUsd = results.reduce((sum, result) => sum + result.aiCostUsd, 0);
  const judgeUsd = results.reduce(
    (sum, result) => sum + result.judgeCostUsd,
    0,
  );
  const run: EvalRun = {
    mode: options.mode,
    startedAt,
    completedAt,
    runtimeMs: Date.parse(completedAt) - startedAtDate.getTime(),
    columns,
    scenarioIds: scenarios.map((scenario) => scenario.id),
    results,
    cost: {
      aiUsd,
      judgeUsd,
      totalUsd: aiUsd + judgeUsd,
      aiTurns,
      judgeCalls,
    },
  };

  const reportDirectory = fileURLToPath(new URL('./reports/', import.meta.url));
  await mkdir(reportDirectory, { recursive: true });
  const reportDate = await availableReportDate(
    new Date(completedAt),
    reportDirectory,
  );
  const markdownPath = join(reportDirectory, reportFilename(reportDate, 'md'));
  const jsonPath = join(reportDirectory, reportFilename(reportDate, 'json'));
  await Promise.all([
    writeFile(markdownPath, renderEvalReport(run), 'utf8'),
    writeFile(jsonPath, `${JSON.stringify(run, null, 2)}\n`, 'utf8'),
  ]);
  if (options.mode === 'smoke') {
    console.log(
      `Smoke run completed: ${results.length} scenario/column pairs, ${run.runtimeMs} ms.`,
    );
  } else if (options.mode === 'filtered') {
    console.log(
      `Filtered run completed: ${results.length} scenario/column pairs, ${run.runtimeMs} ms.`,
    );
  }
  console.log(`Markdown report: ${markdownPath}`);
  console.log(`Raw JSON: ${jsonPath}`);
  console.log(`Total OpenAI cost: $${run.cost.totalUsd.toFixed(6)} USD`);
  console.log(
    `Runtime: ${(run.runtimeMs / 1000).toFixed(1)} seconds; ${run.cost.aiTurns} AI turns; ${run.cost.judgeCalls} judge calls.`,
  );
}

function parseMode(args: string[]): EvalOptions {
  let smoke = false;
  let scenarioRange: EvalOptions['scenarioRange'] = null;
  let agentVersion: EvalOptions['agentVersion'] = null;
  let model: string | null = null;
  for (const arg of args) {
    if (arg === '--smoke') {
      smoke = true;
      continue;
    }
    const rangeMatch = /^--scenario-range=(\d+)-(\d+)$/u.exec(arg);
    if (rangeMatch) {
      const first = Number(rangeMatch[1]);
      const last = Number(rangeMatch[2]);
      if (last < first) {
        throw new Error('The scenario range end must not precede its start.');
      }
      scenarioRange = { first, last };
      continue;
    }
    if (arg.startsWith('--agent-version=')) {
      const value = arg.slice('--agent-version='.length);
      if (value !== 'v1' && value !== 'v2') {
        throw new Error('Agent version must be v1 or v2.');
      }
      agentVersion = value;
      continue;
    }
    if (arg.startsWith('--model=')) {
      model = arg.slice('--model='.length);
      if (model.length === 0) throw new Error('Model must not be empty.');
      continue;
    }
    throw new Error(
      'Usage: pnpm --filter @zenthor/ai eval [--smoke] [--scenario-range=START-END] [--agent-version=v1|v2] [--model=MODEL]',
    );
  }

  const filtered =
    scenarioRange !== null || agentVersion !== null || model !== null;
  if (smoke && filtered) {
    throw new Error('--smoke cannot be combined with eval filters.');
  }
  return {
    mode: smoke ? 'smoke' : filtered ? 'filtered' : 'full',
    scenarioRange,
    agentVersion,
    model,
  };
}

async function main(): Promise<void> {
  try {
    await execute(parseMode(process.argv.slice(2)));
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}

void main();
