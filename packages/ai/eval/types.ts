import type { AgentVersion } from '../src/config.js';
import type { ContactSnapshot } from '../src/config-snapshot.js';
import type { RecordedToolCall, TurnResult } from '../src/runner.js';
import type { AgentPlan } from '../src/tools.js';

export type EvalCustomerMessage = {
  type: string;
  body: string | null;
  caption: string | null;
  transcript: string | null;
  imageUrl: string | null;
};

export type EvalColumn = {
  agentVersion: AgentVersion;
  model: string;
  label: string;
};

export type EvalTurnRecord = {
  turn: number;
  customer: EvalCustomerMessage;
  customerText: string;
  messages: string[];
  toolCalls: RecordedToolCall[];
  handoff: TurnResult['handoff'];
  plan: AgentPlan | null;
  usage: TurnResult['usage'];
  latencyMs: number;
  error: string | null;
  contact: ContactSnapshot;
  photosSent: number;
  lineupIntro?: string | null;
  createdAt: string;
};

export type EvalCheckResult = {
  id: string;
  passed: boolean | null;
  detail?: string;
};

export type JudgeScores = {
  natural: number;
  answered_first: number;
  moved_forward: number;
  portuguese: number;
  comment: string;
};

export type EvalColumnResult = {
  scenarioId: number;
  scenarioName: string;
  column: EvalColumn;
  turns: EvalTurnRecord[];
  transcript: string;
  checks: EvalCheckResult[];
  judge: JudgeScores | null;
  crash: string | null;
  aiCostUsd: number;
  judgeCostUsd: number;
  totalCostUsd: number;
};

export type EvalRun = {
  mode: 'smoke' | 'full' | 'filtered';
  startedAt: string;
  completedAt: string;
  runtimeMs: number;
  columns: EvalColumn[];
  scenarioIds: number[];
  results: EvalColumnResult[];
  cost: {
    aiUsd: number;
    judgeUsd: number;
    totalUsd: number;
    aiTurns: number;
    judgeCalls: number;
  };
};
