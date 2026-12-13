import { TIMEZONE } from '@zenthor/core';

const reasonLabels: Record<string, string> = {
  automations_disabled: 'automações desligadas',
  template_disabled: 'mensagem desativada',
  opt_out: 'contato não quer receber mensagens',
  automations_paused: 'automações pausadas para o contato',
  visit_not_scheduled: 'visita não está agendada',
  expired: 'horário da visita já passou',
  lead_messaged_today: 'o cliente já falou no dia',
  daily_cap: 'limite diário de mensagens atingido',
  outside_opening_hours: 'fora do horário da loja',
  min_gap: 'intervalo mínimo entre mensagens',
  no_channel: 'nenhum WhatsApp conectado',
  other_inbox: 'conversa em Outros',
  replanned: 'horário alterado',
  rescheduled: 'visita remarcada',
  visit_cancelled: 'visita cancelada',
  visit_closed: 'visita encerrada',
  contact_won: 'contato ganhou',
  contact_lost: 'contato perdido',
  error: 'falha no envio',
  empty_message: 'mensagem vazia',
};

function timeLabel(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIMEZONE,
  }).format(new Date(value));
}

function skippedReasonLabel(reason: string | null) {
  if (!reason) return 'motivo não informado';
  if (reason.startsWith('deferred:')) {
    const key = reason.slice('deferred:'.length);
    if (key === 'channel_offline') return 'WhatsApp desconectado';
    return reasonLabels[key] ?? 'aguardando novo horário';
  }
  return reasonLabels[reason] ?? 'motivo não informado';
}

export function automationMessageStatusLabel(
  status: string,
  skipReason: string | null,
  scheduledFor: string,
  updatedAt = scheduledFor,
) {
  if (skipReason === 'send_failed') return 'falhou ao enviar';
  if (skipReason === 'visit_changed' || skipReason === 'client_id_conflict') {
    return 'não enviada';
  }
  if (skipReason?.startsWith('deferred:')) {
    return `adiada: ${skippedReasonLabel(skipReason)}`;
  }
  if (status === 'sent') return `enviada às ${timeLabel(updatedAt)}`;
  if (status === 'scheduled') return 'agendada';
  if (status === 'skipped') {
    if (skipReason === 'outside_opening_hours') {
      return skippedReasonLabel(skipReason);
    }
    return `não enviada: ${skippedReasonLabel(skipReason)}`;
  }
  if (status === 'failed') {
    return `falha no envio: ${skippedReasonLabel(skipReason)}`;
  }
  if (status === 'cancelled') {
    return `cancelada: ${skippedReasonLabel(skipReason)}`;
  }
  return 'não enviada';
}
