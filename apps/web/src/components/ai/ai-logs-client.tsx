'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Chip } from '@/components/ui/chip';
import { Button } from '@/components/ui/button';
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
    <div className="space-y-5">
      <header>
        <h1 className="text-page-title">{copy.title}</h1>
        <p className="mt-1 text-size-label text-texto2">{copy.description}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-size-label font-medium text-marinho">
          {monthlySummary}
          {summary.unpricedCalls > 0
            ? copy.unpricedCalls.replace(
                '{count}',
                String(summary.unpricedCalls),
              )
            : ''}
        </p>
        <div aria-label={copy.origin} className="flex flex-wrap gap-2">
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
      </div>
      {rows.length === 0 ? (
        <div className="rounded-card border border-fio bg-branco p-8 text-center">
          <p className="text-size-label text-texto2">
            {ptBR.aiSettings.testChat.logs.empty}
          </p>
        </div>
      ) : (
        <Table containerClassName="max-h-log-viewport">
          <TableHeader>
            <TableRow>
              <TableHead>{copy.when}</TableHead>
              <TableHead>{copy.origin}</TableHead>
              <TableHead>{copy.customerSaid}</TableHead>
              <TableHead>{copy.aiReplied}</TableHead>
              <TableHead>{copy.tools}</TableHead>
              <TableHead>{copy.handoff}</TableHead>
              <TableHead>{copy.cost}</TableHead>
              <TableHead>{copy.error}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                className="cursor-pointer"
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
                <TableCell className="whitespace-nowrap">
                  {dateLabel(row.createdAt)}
                </TableCell>
                <TableCell>
                  {row.mode === 'test' ? (
                    <span className="rounded-full border border-fio bg-faixa px-2 py-1 text-size-caption">
                      {copy.test}
                    </span>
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
                <TableCell>{row.tools.join(', ') || copy.noValue}</TableCell>
                <TableCell>{handoffReason(row.handoffReason)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {row.costUsd === null ? copy.noValue : money(row.costUsd)}
                </TableCell>
                <TableCell>
                  {row.error ? (
                    <span className="rounded-full bg-alerta/10 px-2 py-1 text-size-caption font-medium text-alerta">
                      {row.error}
                    </span>
                  ) : (
                    copy.noValue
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
          className="w-log-dialog max-w-full overflow-y-auto p-5"
          closeLabel={copy.close}
          side="right"
        >
          {selected ? (
            <>
              <SheetTitle>
                {selected.mode === 'test'
                  ? copy.test
                  : (selected.contactName ?? copy.unnamed)}
              </SheetTitle>
              <SheetDescription>
                {dateLabel(selected.createdAt)}
              </SheetDescription>
              <div className="mt-5 space-y-5">
                <section className="space-y-2">
                  <h3 className="text-size-label font-semibold">
                    {copy.messages}
                  </h3>
                  {selected.history.map((message, index) => {
                    const item = record(message);
                    return (
                      <p className="text-size-label text-texto2" key={index}>
                        <span className="font-medium text-marinho">
                          {item.role === 'user'
                            ? copy.customerSaid
                            : item.role === 'assistant'
                              ? copy.aiReplied
                              : String(item.role ?? '')}
                          :
                        </span>{' '}
                        {typeof item.content === 'string'
                          ? item.content
                          : pretty(item.content)}
                      </p>
                    );
                  })}
                  {selected.messages.map((message, index) => (
                    <p
                      className="text-size-label text-marinho"
                      key={`out-${index}`}
                    >
                      {copy.aiReplied}: {message}
                    </p>
                  ))}
                </section>
                {selected.notes.length ? (
                  <section className="space-y-2">
                    <h3 className="text-size-label font-semibold">
                      {copy.notes}
                    </h3>
                    <ul className="list-disc space-y-1 pl-5 text-size-label text-texto2">
                      {selected.notes.map((note, index) => (
                        <li key={index}>{note}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {selected.dropped.length ? (
                  <section className="space-y-2">
                    <h3 className="text-size-label font-semibold">
                      {copy.droppedMessages}
                    </h3>
                    <ul className="space-y-1 text-size-caption text-texto2">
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
                  </section>
                ) : null}
                <section className="space-y-2">
                  <h3 className="text-size-label font-semibold">
                    {copy.toolCalls}
                  </h3>
                  {selected.toolCalls.length ? (
                    selected.toolCalls.map((call, index) => {
                      const item = record(call);
                      return (
                        <div
                          className="space-y-1 rounded-control border border-fio p-3"
                          key={index}
                        >
                          <p className="text-size-caption font-semibold">
                            {String(item.name ?? '')}
                          </p>
                          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-size-caption">
                            {pretty({
                              args: item.arguments,
                              result: item.result,
                            })}
                          </pre>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-size-caption text-texto2">
                      {copy.noValue}
                    </p>
                  )}
                </section>
                {selected.handoff ? (
                  <section className="space-y-2">
                    <h3 className="text-size-label font-semibold">
                      {copy.transition}
                    </h3>
                    <p className="text-size-label text-texto2">
                      {handoffReason(selected.handoffReason)}
                    </p>
                  </section>
                ) : null}
                <section className="grid grid-cols-2 gap-3 rounded-control border border-fio p-3 text-size-caption">
                  <span>{copy.inputTokens}</span>
                  <span className="text-right">{selected.inputTokens}</span>
                  <span>{copy.cachedTokens}</span>
                  <span className="text-right">
                    {selected.cachedInputTokens}
                  </span>
                  <span>{copy.outputTokens}</span>
                  <span className="text-right">{selected.outputTokens}</span>
                  <span>{copy.latency}</span>
                  <span className="text-right">
                    {selected.latencyMs === null
                      ? copy.noValue
                      : `${selected.latencyMs} ms`}
                  </span>
                  <span>{copy.rounds}</span>
                  <span className="text-right">{selected.rounds}</span>
                </section>
                <details className="rounded-control border border-fio p-3">
                  <summary className="cursor-pointer text-size-label font-medium">
                    {copy.systemPrompt}
                  </summary>
                  <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-size-caption">
                    {selected.systemPrompt}
                  </pre>
                </details>
                <details className="rounded-control border border-fio p-3">
                  <summary className="cursor-pointer text-size-label font-medium">
                    {copy.sentHistory}
                  </summary>
                  <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-size-caption">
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
