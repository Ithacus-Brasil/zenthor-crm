'use client';

import { TIMEZONE, zonedLocalDayKey } from '@zenthor/core';
import { useState } from 'react';
import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import {
  cancelVisitAction,
  confirmVisitAction,
  markVisitAttendedAction,
  markVisitNoShowAction,
} from '@/app/(app)/agenda/actions';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Tag } from '@/components/ui/tag';
import { Textarea } from '@/components/ui/textarea';
import { formatAgendaTime } from '@/lib/agenda/calendar';
import type { AgendaVisit } from '@/lib/agenda/page-data';
import { automationMessageStatusLabel } from '@/lib/visits/automation-status';
import { cn } from '@/lib/utils';

type VisitDetailsProps = {
  onOpenChange: (open: boolean) => void;
  onReschedule: () => void;
  onUpdated: () => void;
  open: boolean;
  visit: AgendaVisit;
};

function visitStatusLabel(visit: AgendaVisit) {
  if (visit.status === 'scheduled') {
    return visit.confirmed_at ? 'Confirmada' : 'Aguardando confirmação';
  }
  if (visit.status === 'attended') return 'Compareceu';
  if (visit.status === 'no_show') return 'Não veio';
  if (visit.status === 'cancelled') return 'Cancelada';
  return 'Remarcada';
}

function visitStatusClass(visit: AgendaVisit) {
  if (visit.status === 'scheduled' && visit.confirmed_at) {
    return 'bg-marinho text-branco';
  }
  if (visit.status === 'scheduled') return 'bg-faixa text-marinho';
  if (visit.status === 'attended') return 'bg-verde/12 text-verde';
  if (visit.status === 'no_show') return 'bg-alerta/8 text-alerta';
  return 'bg-fundo text-texto2';
}

function dateTimeLabel(value: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: TIMEZONE,
  }).formatToParts(new Date(value));
  const weekday = parts
    .find((part) => part.type === 'weekday')
    ?.value.replace('.', '');
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${weekday?.charAt(0).toLocaleUpperCase('pt-BR')}${weekday?.slice(1)}, ${day}/${month}`;
}

function clockLabel(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).format(new Date(value));
}

function confirmedAtLabel(value: string) {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: TIMEZONE,
  }).formatToParts(new Date(value));
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${day}/${month} ${clockLabel(value)}`;
}

function MessageRow({
  code,
  scheduledFor,
  updatedAt,
  status,
  skipReason,
}: {
  code: string;
  scheduledFor: string;
  updatedAt?: string;
  status: string;
  skipReason: string | null;
}) {
  const title = code === 'M5' ? 'Confirmação' : 'Lembrete';
  return (
    <p className="text-[13px] text-texto2">
      {title} {clockLabel(scheduledFor)} —{' '}
      {automationMessageStatusLabel(
        status,
        skipReason,
        scheduledFor,
        updatedAt,
      )}
    </p>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3 py-1.5 text-[13px]">
      <span className="text-texto2">{label}</span>
      <span className="text-right font-medium text-marinho">{value}</span>
    </div>
  );
}

export function VisitDetails({
  onOpenChange,
  onReschedule,
  onUpdated,
  open,
  visit,
}: VisitDetailsProps) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const start = new Date(visit.starts_at);
  const end = new Date(start.getTime() + visit.duration_min * 60_000);
  const today = zonedLocalDayKey(new Date(), TIMEZONE);
  const visitDay = zonedLocalDayKey(start, TIMEZONE);
  const canRecordOutcome = visitDay <= today;
  const contactName =
    visit.contact?.name ??
    (visit.contact?.phone ? formatPhoneBR(visit.contact.phone) : 'Contato');
  const messages = visit.scheduledMessages;
  const confirmation = messages.find(({ code }) => code === 'M5');
  const reminder = messages.find(({ code }) => code === 'M6');

  async function runAction(
    action: () => Promise<{ error?: string; ok?: boolean }>,
    successMessage?: string,
  ) {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? 'Não foi possível atualizar a visita.');
        return false;
      }
      if (successMessage) setToast(successMessage);
      onUpdated();
      return true;
    } catch {
      setError('Não foi possível atualizar a visita. Tente novamente.');
      return false;
    } finally {
      setPending(false);
    }
  }

  async function cancelVisit() {
    const canceled = await runAction(() =>
      cancelVisitAction(visit.id, cancelReason),
    );
    if (canceled) {
      setCancelOpen(false);
      onOpenChange(false);
    }
  }

  async function markNoShow() {
    await runAction(
      () => markVisitNoShowAction(visit.id),
      'Não veio. Tarefa de reagendamento criada.',
    );
  }

  return (
    <>
      <Modal
        contentClassName="max-w-[560px]"
        hideFooter
        onOpenChange={onOpenChange}
        open={open}
        scrollableBody
        subtitle={
          visit.contact?.phone ? formatPhoneBR(visit.contact.phone) : undefined
        }
        title="Detalhes da visita"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {visit.contact ? (
              <Link
                className="text-[15px] font-semibold text-marinho underline-offset-2 hover:underline"
                href={`/contatos/${visit.contact.id}`}
              >
                {contactName}
              </Link>
            ) : (
              <p className="text-[15px] font-semibold text-marinho">
                {contactName}
              </p>
            )}
            <Tag
              className={cn('px-2.5 py-1 text-[12px]', visitStatusClass(visit))}
            >
              {visitStatusLabel(visit)}
            </Tag>
          </div>

          <p className="text-[14px] font-semibold text-marinho">
            {dateTimeLabel(visit.starts_at)} · {formatAgendaTime(start)}–
            {formatAgendaTime(end)}
          </p>

          <div className="divide-y divide-fio border-y border-fio py-1">
            <InfoRow
              label="Modelo"
              value={visit.productModel ?? 'Sem modelo'}
            />
            <InfoRow label="Vendedor" value={visit.sellerName ?? '—'} />
          </div>

          {visit.notes ? (
            <div className="space-y-1">
              <p className="text-[12px] font-medium text-texto2">Observações</p>
              <p className="whitespace-pre-wrap text-[13px] text-marinho">
                {visit.notes}
              </p>
            </div>
          ) : null}

          <div className="space-y-1 rounded-control bg-fundo p-3">
            {confirmation ? (
              <MessageRow
                code={confirmation.code}
                scheduledFor={confirmation.scheduled_for}
                status={confirmation.status}
                skipReason={confirmation.skip_reason}
                updatedAt={confirmation.updated_at}
              />
            ) : (
              <p className="text-[13px] text-texto2">
                Confirmação: não agendada
              </p>
            )}
            {reminder ? (
              <MessageRow
                code={reminder.code}
                scheduledFor={reminder.scheduled_for}
                status={reminder.status}
                skipReason={reminder.skip_reason}
                updatedAt={reminder.updated_at}
              />
            ) : (
              <p className="text-[13px] text-texto2">
                Lembrete 30 min antes: desligado
              </p>
            )}
          </div>

          {visit.status === 'scheduled' ? (
            <div className="flex flex-wrap gap-2">
              {visit.contact?.conversationId ? (
                <Button asChild variant="secondary">
                  <Link
                    href={`/conversas?c=${encodeURIComponent(visit.contact.conversationId)}`}
                  >
                    Abrir conversa
                  </Link>
                </Button>
              ) : null}
              {!visit.confirmed_at ? (
                <Button
                  disabled={pending}
                  onClick={() => {
                    void runAction(() => confirmVisitAction(visit.id)).then(
                      (done) => {
                        if (done) onOpenChange(false);
                      },
                    );
                  }}
                  type="button"
                >
                  Confirmar
                </Button>
              ) : (
                <span className="inline-flex h-10 items-center text-[13px] font-medium text-marinho">
                  Confirmada em {confirmedAtLabel(visit.confirmed_at)}
                </span>
              )}
              <Button
                disabled={pending}
                onClick={onReschedule}
                type="button"
                variant="secondary"
              >
                Remarcar
              </Button>
              <Button
                disabled={pending}
                onClick={() => setCancelOpen(true)}
                type="button"
                variant="destructive"
              >
                Cancelar visita
              </Button>
            </div>
          ) : visit.contact?.conversationId ? (
            <Button asChild variant="secondary">
              <Link
                href={`/conversas?c=${encodeURIComponent(visit.contact.conversationId)}`}
              >
                Abrir conversa
              </Link>
            </Button>
          ) : null}

          {visit.status === 'scheduled' && canRecordOutcome ? (
            <div className="flex flex-wrap gap-2 border-t border-fio pt-4">
              <Button
                disabled={pending}
                onClick={() => {
                  void runAction(() => markVisitAttendedAction(visit.id)).then(
                    (done) => {
                      if (done) onOpenChange(false);
                    },
                  );
                }}
                type="button"
              >
                Compareceu
              </Button>
              <Button
                className="text-alerta"
                disabled={pending}
                onClick={() => void markNoShow()}
                type="button"
                variant="secondary"
              >
                Não veio
              </Button>
            </div>
          ) : null}

          {visit.status === 'cancelled' && visit.cancel_reason ? (
            <p className="text-[13px] text-texto2">
              Motivo do cancelamento: {visit.cancel_reason}
            </p>
          ) : null}
          {toast ? (
            <p
              className="rounded-control bg-verde/12 px-3 py-2 text-[13px] text-verde"
              role="status"
            >
              {toast}
            </p>
          ) : null}
          {error && !cancelOpen ? (
            <p className="text-[13px] text-alerta" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        cancelDisabled={pending}
        cancelLabel="Voltar"
        confirmDisabled={pending}
        confirmLabel={pending ? 'Cancelando…' : 'Cancelar visita'}
        onConfirm={() => void cancelVisit()}
        onOpenChange={setCancelOpen}
        open={cancelOpen}
        title="Cancelar visita"
      >
        <div className="space-y-2">
          <Label htmlFor="visit-cancel-reason">Motivo (opcional)</Label>
          <Textarea
            id="visit-cancel-reason"
            maxLength={500}
            onChange={(event) =>
              setCancelReason(event.target.value.slice(0, 500))
            }
            placeholder="Informe o motivo do cancelamento"
            rows={2}
            value={cancelReason}
          />
          <p aria-live="polite" className="text-right text-[11px] text-texto2">
            {cancelReason.length}/500
          </p>
          {error ? (
            <p className="text-[13px] text-alerta" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
