import { CHECK_IDS } from './checks.js';
import type { EvalColumnResult, EvalRun, JudgeScores } from './types.js';

const rubricFields: { key: keyof JudgeScores; label: string }[] = [
  { key: 'natural', label: 'natural' },
  { key: 'answered_first', label: 'answered_first' },
  { key: 'moved_forward', label: 'moved_forward' },
  { key: 'portuguese', label: 'portuguese' },
];

function average(values: number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function averageText(value: number | null): string {
  return value === null ? '—' : value.toFixed(2);
}

function costText(value: number | null): string {
  return value === null ? '—' : value.toFixed(6);
}

function checksText(results: EvalColumnResult[], id: string): string {
  const outcomes = results.flatMap((result) => {
    const outcome = result.checks.find((item) => item.id === id);
    return outcome && outcome.passed !== null ? [outcome.passed] : [];
  });
  if (outcomes.length === 0) return '—';
  const passed = outcomes.filter(Boolean).length;
  return `${passed}/${outcomes.length} (${Math.round((passed / outcomes.length) * 100)}%)`;
}

function columnResults(run: EvalRun, label: string): EvalColumnResult[] {
  return run.results.filter((result) => result.column.label === label);
}

function summaryValue(
  run: EvalRun,
  label: string,
  key: keyof JudgeScores,
): string {
  return averageText(
    average(
      columnResults(run, label).flatMap((result) =>
        result.judge ? [result.judge[key] as number] : [],
      ),
    ),
  );
}

function averageAiCost(run: EvalRun, label: string): number | null {
  const results = columnResults(run, label);
  const turns = results.reduce(
    (count, result) => count + result.turns.length,
    0,
  );
  if (turns === 0) return null;
  return results.reduce((cost, result) => cost + result.aiCostUsd, 0) / turns;
}

function averageLatency(run: EvalRun, label: string): number | null {
  return average(
    columnResults(run, label).flatMap((result) =>
      result.turns.map((turn) => turn.latencyMs),
    ),
  );
}

function summaryTable(run: EvalRun): string[] {
  const headers = ['Métrica', ...run.columns.map((column) => column.label)];
  const rows: string[][] = CHECK_IDS.map((id) => [
    id,
    ...run.columns.map((column) =>
      checksText(columnResults(run, column.label), id),
    ),
  ]);

  for (const field of rubricFields) {
    rows.push([
      `avg ${field.label}`,
      ...run.columns.map((column) =>
        summaryValue(run, column.label, field.key),
      ),
    ]);
  }

  rows.push([
    'avg cost per AI turn (USD)',
    ...run.columns.map((column) => costText(averageAiCost(run, column.label))),
  ]);
  rows.push([
    'avg cost per AI turn (R$ at 5.70)',
    ...run.columns.map((column) => {
      const cost = averageAiCost(run, column.label);
      return costText(cost === null ? null : cost * 5.7);
    }),
  ]);
  rows.push([
    'avg latency (ms)',
    ...run.columns.map((column) => {
      const latency = averageLatency(run, column.label);
      return latency === null ? '—' : latency.toFixed(0);
    }),
  ]);

  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ];
}

function checkStatus(result: EvalColumnResult | undefined, id: string): string {
  const passed = result?.checks.find((check) => check.id === id)?.passed;
  if (passed === null || passed === undefined) return '—';
  return passed ? 'pass' : 'fail';
}

function scenarioSection(scenarioId: number, run: EvalRun): string[] {
  const scenarioResults = run.results.filter(
    (result) => result.scenarioId === scenarioId,
  );
  const scenarioName = scenarioResults[0]?.scenarioName ?? 'scenario';
  const lines = [`## ${scenarioId}. ${scenarioName}`, ''];
  const checkHeaders = ['Check', ...run.columns.map((column) => column.label)];
  lines.push(`| ${checkHeaders.join(' | ')} |`);
  lines.push(`| ${checkHeaders.map(() => '---').join(' | ')} |`);
  for (const id of CHECK_IDS) {
    lines.push(
      `| ${id} | ${run.columns
        .map((column) =>
          checkStatus(
            scenarioResults.find(
              (result) => result.column.label === column.label,
            ),
            id,
          ),
        )
        .join(' | ')} |`,
    );
  }

  for (const column of run.columns) {
    const result = scenarioResults.find(
      (item) => item.column.label === column.label,
    );
    lines.push('', `### ${column.label}`, '', '```text');
    lines.push(result?.transcript || '(sem mensagens)');
    lines.push('```');
    if (result?.judge) {
      lines.push('', `**Judge comment:** ${result.judge.comment}`);
    }
    if (result?.crash) lines.push('', `**Crash:** ${result.crash}`);
  }
  return lines;
}

export function renderEvalReport(run: EvalRun): string {
  const reportDate = new Date(run.startedAt)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
  const scenarioIds = [
    ...new Set(run.results.map((result) => result.scenarioId)),
  ];
  const lines = [
    '# AI v2 eval',
    '',
    `- Date: ${reportDate} UTC`,
    '- Models: gpt-4.1-mini, gpt-6-luna',
    '- Agent versions: v1, v2',
    '- Fixture: Zenthor EV; three in-stock models, one active out-of-stock model, one discontinued model; four payment methods; five enabled FAQs; fixed Wednesday time with one closed-hours scenario.',
    '',
    '## Summary',
    '',
    ...summaryTable(run),
  ];

  for (const scenarioId of scenarioIds) {
    lines.push('', ...scenarioSection(scenarioId, run));
  }

  return `${lines.join('\n')}\n`;
}
