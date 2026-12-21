'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Chip } from '@/components/ui/chip';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/tag';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { loadMoreAiLogsAction } from '@/app/(app)/ia/logs-actions';
import type {
  AiLogCursor,
  AiLogFilter,
  AiLogRow,
  AiLogSummary,
} from '@/lib/ai/logs-data';
import type { AgentPlan } from '@zenthor/ai';
import { ptBR } from '@/lib/i18n/pt-BR';

function dateLabel(value: string): string {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    minute: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).formatToParts(new Date(value));
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}/${part('month')} ${part('hour')}:${part('minute')}`;
}

function money(value: number): string {
  return `US$ ${value.toFixed(4).replace('.', ',')}`;
}

function handoffReason(value: string | null): string {
  if (!value) return ptBR.aiSettings.testChat.logs.noValue;
  const labels = ptBR.aiSettings.testChat.annotations.handoffReasons;
  return labels[value as keyof typeof labels] ?? value;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function pretty(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function planAskLabel(plan: AgentPlan): string {
  const copy = ptBR.aiSettings.testChat.logs;
  if (!plan.ask_slot || !plan.ask_style) return copy.none;
  return `${copy.askSlotLabels[plan.ask_slot]} (${copy.askStyleLabels[plan.ask_style]})`;
}

export function AiLogsClient({
  initialRows,
  initialCursor,
  filter,
  summary,
}: {
  initialRows: AiLogRow[];
  initialCursor: AiLogCursor | null;
  filter: AiLogFilter;
  summary: AiLogSummary;
}) {
  const router = useRouter();
  const copy = ptBR.aiSettings.testChat.logs;
  const [rows, setRows] = useState(initialRows);
  const [cursor, setCursor] = useState(initialCursor);
  const [selected, setSelected] = useState<AiLogRow | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setRows(initialRows);
    setCursor(initialCursor);
    setSelected(null);
  }, [initialRows, initialCursor, filter]);

  const monthlySummary = copy.thisMonth
    .replace('{responses}', String(summary.responseCount))
    .replace('{cost}', summary.costUsd.toFixed(4).replace('.', ','))
    .replace('{tests}', String(summary.testCount));

  function chooseFilter(nextFilter: AiLogFilter) {
    router.push(`/ia/registros?origem=${nextFilter}`);
  }

  function loadMore() {
    if (!cursor || pending) return;
    startTransition(() => {
      void loadMoreAiLogsAction({ filter, cursor }).then((result) => {
        if ('error' in result) return;
        setRows((current) => [...current, ...result.rows]);
        setCursor(result.nextCursor);
      });
    });
  }

  return (
    <div className="w-full space-y-4">
      <header>
        <h1 className="text-page-title text-marinho">{copy.title}</h1>
        <p className="mt-1 text-size-label text-texto2">{copy.description}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          aria-label={copy.origin}
          className="flex flex-wrap gap-2"
          role="group"
        >
          {(
            [
              ['todos', copy.all],
              ['ao-vivo', copy.live],
              ['teste', copy.test],
            ] as const
          ).map(([value, label]) => (
            <Chip
              key={value}
              onClick={() => chooseFilter(value)}
              selected={filter === value}
            >
              {label}
            </Chip>
          ))}
        </div>
        <p className="text-size-label text-texto2">
          {monthlySummary}
          {summary.unpricedCalls > 0
            ? copy.unpricedCalls.replace(
                '{count}',
                String(summary.unpricedCalls),
              )
            : ''}
        </p>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-card border border-fio bg-branco px-5 py-10 text-center">
          <p className="text-size-label text-texto2">{copy.empty}</p>
        </div>
      ) : (
        <Table containerClassName="max-h-log-viewport">
          <TableHeader className="sticky top-0 z-base">
            <TableRow>
              <TableHead>{copy.when}</TableHead>
              <TableHead>{copy.origin}</TableHead>
              <TableHead>{copy.customerSaid}</TableHead>
              <TableHead>{copy.aiReplied}</TableHead>
              <TableHead>{copy.tools}</TableHead>
              <TableHead>{copy.handoff}</TableHead>
              <TableHead className="text-right">{copy.cost}</TableHead>
              <TableHead>{copy.error}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                className="cursor-pointer focus-visible:bg-linha-hover focus-visible:outline-none"
                key={row.id}
                onClick={() => setSelected(row)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelected(row);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <TableCell className="whitespace-nowrap text-texto2">
                  {dateLabel(row.createdAt)}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {row.mode === 'test' ? (
                    <Tag>{copy.test}</Tag>
                  ) : row.conversationId ? (
                    <Link
                      className="font-medium text-marinho underline-offset-2 hover:underline"
                      href={`/conversas?c=${row.conversationId}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {row.contactName ?? copy.unnamed}
                    </Link>
                  ) : (
                    (row.contactName ?? copy.unnamed)
                  )}
                </TableCell>
                <TableCell className="max-w-48 truncate">
                  {row.customerSaid}
                </TableCell>
                <TableCell className="max-w-48 truncate">
                  {row.aiReplied}
                </TableCell>
                <TableCell className="text-texto2">
                  {row.tools.join(', ') || copy.noValue}
                </TableCell>
                <TableCell className="text-texto2">
                  {handoffReason(row.handoffReason)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {row.costUsd === null ? copy.noValue : money(row.costUsd)}
                </TableCell>
                <TableCell>
                  {row.error ? (
                    <Tag className="bg-alerta-fundo text-alerta">
                      {row.error}
                    </Tag>
                  ) : (
                    <span className="text-texto2">{copy.noValue}</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {cursor ? (
        <div className="flex justify-center">
          <Button disabled={pending} onClick={loadMore} variant="secondary">
            {pending ? copy.loading : copy.loadMore}
          </Button>
        </div>
      ) : null}
      <Sheet
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        open={selected !== null}
      >
        <SheetContent
          className="w-log-dialog max-w-full overflow-y-auto p-6"
          closeLabel={copy.close}
          side="right"
        >
          {selected ? (
            <>
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <SheetTitle className="text-size-title-small font-bold text-marinho">
                  {selected.mode === 'test'
                    ? copy.test
                    : (selected.contactName ?? copy.unnamed)}
                </SheetTitle>
                {selected.error ? (
                  <Tag className="bg-alerta-fundo text-alerta">
                    {copy.error}
                  </Tag>
                ) : null}
              </div>
              <SheetDescription className="mt-1 text-size-label text-texto2">
                {dateLabel(selected.createdAt)}
              </SheetDescription>
              <div className="mt-5 space-y-5">
                <LogSection title={copy.messages}>
                  <div className="space-y-2 rounded-card bg-fundo p-3">
                    {selected.history.map((message, index) => {
                      const item = record(message);
                      const fromCustomer = item.role === 'user';
                      return (
                        <div
                          className={`flex flex-col ${fromCustomer ? 'items-start' : 'items-end'}`}
                          key={index}
                        >
                          <span className="mb-0.5 text-size-caption font-medium text-texto2">
                            {fromCustomer
                              ? copy.customerSaid
                              : item.role === 'assistant'
                                ? copy.aiReplied
                                : String(item.role ?? '')}
                          </span>
                          <p
                            className={`max-w-chat-response whitespace-pre-wrap break-words rounded-bubble px-3 py-2 text-size-label text-marinho ${
                              fromCustomer ? 'bg-branco' : 'bg-faixa'
                            }`}
                          >
                            {typeof item.content === 'string'
                              ? item.content
                              : pretty(item.content)}
                          </p>
                        </div>
                      );
                    })}
                    {selected.messages.map((message, index) => (
                      <div
                        className="flex flex-col items-end"
                        key={`out-${index}`}
                      >
                        <span className="mb-0.5 text-size-caption font-medium text-texto2">
                          {copy.aiReplied}
                        </span>
                        <p className="max-w-chat-response whitespace-pre-wrap break-words rounded-bubble border border-marinho bg-faixa px-3 py-2 text-size-label text-marinho">
                          {message}
                        </p>
                      </div>
                    ))}
                  </div>
                </LogSection>
                {selected.plan ? (
                  <LogSection title={copy.reasoning}>
                    <dl className="space-y-1 text-size-label text-texto2">
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.customerWants}:{' '}
                        </dt>
                        <dd className="inline">
                          {selected.plan.customer_wants}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.goalNow}:{' '}
                        </dt>
                        <dd className="inline">
                          {copy.reasoningGoals[selected.plan.goal_now]}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.askSlot}:{' '}
                        </dt>
                        <dd className="inline">
                          {planAskLabel(selected.plan)}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.openQuestions}:{' '}
                        </dt>
                        <dd className="inline">
                          {selected.plan.open_customer_questions.join('; ') ||
                            copy.none}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.faqUsed}:{' '}
                        </dt>
                        <dd className="inline">
                          {selected.plan.faq_used || copy.none}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-medium text-marinho">
                          {copy.why}:{' '}
                        </dt>
                        <dd className="inline">{selected.plan.why}</dd>
                      </div>
                    </dl>
                  </LogSection>
                ) : null}
                {!selected.plan && selected.notes.length ? (
                  <LogSection title={copy.notes}>
                    <ul className="list-disc space-y-1 pl-5 text-size-label text-texto2">
                      {selected.notes.map((note, index) => (
                        <li key={index}>{note}</li>
                      ))}
                    </ul>
                  </LogSection>
                ) : null}
                {selected.dropped.length ? (
                  <LogSection title={copy.droppedMessages}>
                    <ul className="space-y-1 text-size-label text-texto2">
                      {selected.dropped.map((dropped, index) => {
                        const item = record(dropped);
                        const reasons =
                          ptBR.aiSettings.testChat.annotations.droppedReasons;
                        const reason =
                          typeof item.reason === 'string' &&
                          Object.hasOwn(reasons, item.reason)
                            ? reasons[item.reason as keyof typeof reasons]
                            : String(item.reason ?? '');
                        return (
                          <li key={index}>
                            {typeof item.text === 'string' ? item.text : ''}
                            {reason ? ` — ${reason}` : ''}
                          </li>
                        );
                      })}
                    </ul>
                  </LogSection>
                ) : null}
                <LogSection title={copy.toolCalls}>
                  {selected.toolCalls.length ? (
                    <div className="space-y-2">
                      {selected.toolCalls.map((call, index) => {
                        const item = record(call);
                        return (
                          <div
                            className="space-y-1 rounded-control border border-fio p-3"
                            key={index}
                          >
                            <p className="text-size-label font-semibold text-marinho">
                              {String(item.name ?? '')}
                            </p>
                            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-size-caption text-texto2">
                              {pretty({
                                args: item.arguments,
                                result: item.result,
                              })}
                            </pre>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-size-label text-texto2">
                      {copy.noValue}
                    </p>
                  )}
                </LogSection>
                {selected.handoff ? (
                  <LogSection title={copy.transition}>
                    <p className="text-size-label text-marinho">
                      {handoffReason(selected.handoffReason)}
                    </p>
                  </LogSection>
                ) : null}
                <LogSection title={copy.tokens}>
                  <dl className="divide-y divide-fio rounded-control border border-fio text-size-label">
                    {(
                      [
                        [copy.inputTokens, selected.inputTokens],
                        [copy.cachedTokens, selected.cachedInputTokens],
                        [copy.outputTokens, selected.outputTokens],
                        [
                          copy.latency,
                          selected.latencyMs === null
                            ? copy.noValue
                            : `${selected.latencyMs} ms`,
                        ],
                        [copy.rounds, selected.rounds],
                      ] as const
                    ).map(([label, value]) => (
                      <div
                        className="flex items-center justify-between gap-3 px-3 py-2"
                        key={label}
                      >
                        <dt className="text-texto2">{label}</dt>
                        <dd className="tabular-nums text-marinho">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </LogSection>
                <details className="rounded-control border border-fio p-3">
                  <summary className="cursor-pointer text-size-label font-medium text-marinho">
                    {copy.systemPrompt}
                  </summary>
                  <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-size-caption text-texto2">
                    {selected.systemPrompt}
                  </pre>
                </details>
                <details className="rounded-control border border-fio p-3">
                  <summary className="cursor-pointer text-size-label font-medium text-marinho">
                    {copy.sentHistory}
                  </summary>
                  <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-size-caption text-texto2">
                    {pretty(selected.history)}
                  </pre>
                </details>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function LogSection({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-size-label font-semibold text-marinho">{title}</h3>
      {children}
    </section>
  );
}
