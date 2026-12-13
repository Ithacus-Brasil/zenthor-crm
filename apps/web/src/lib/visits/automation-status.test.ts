import { describe, expect, it } from 'vitest';
import { automationMessageStatusLabel } from './automation-status.js';

describe('automationMessageStatusLabel', () => {
  it.each([
    ['automations_disabled', 'não enviada: automações desligadas'],
    ['template_disabled', 'não enviada: mensagem desativada'],
    ['opt_out', 'não enviada: contato não quer receber mensagens'],
    ['automations_paused', 'não enviada: automações pausadas para o contato'],
    ['visit_not_scheduled', 'não enviada: visita não está agendada'],
    ['expired', 'não enviada: horário da visita já passou'],
    ['lead_messaged_today', 'não enviada: o cliente já falou no dia'],
    ['daily_cap', 'não enviada: limite diário de mensagens atingido'],
    ['outside_opening_hours', 'fora do horário da loja'],
    ['min_gap', 'não enviada: intervalo mínimo entre mensagens'],
    ['no_channel', 'não enviada: nenhum WhatsApp conectado'],
    ['other_inbox', 'não enviada: conversa em Outros'],
  ])('labels skip reason %s', (reason, expected) => {
    expect(automationMessageStatusLabel('skipped', reason, '')).toBe(expected);
  });

  it.each([
    ['deferred:outside_opening_hours', 'adiada: fora do horário da loja'],
    ['deferred:min_gap', 'adiada: intervalo mínimo entre mensagens'],
    ['deferred:channel_offline', 'adiada: WhatsApp desconectado'],
  ])('labels deferred reason %s', (reason, expected) => {
    expect(automationMessageStatusLabel('scheduled', reason, '')).toBe(
      expected,
    );
  });

  it.each([
    ['failed', 'send_failed', 'falhou ao enviar'],
    ['cancelled', 'visit_changed', 'não enviada'],
    ['skipped', 'client_id_conflict', 'não enviada'],
    ['skipped', 'empty_message', 'não enviada: mensagem vazia'],
  ])('labels $2 as $3', (status, reason, expected) => {
    expect(automationMessageStatusLabel(status, reason, '')).toBe(expected);
  });

  it('shows sent time in the store timezone', () => {
    expect(
      automationMessageStatusLabel('sent', null, '2026-12-16T13:30:00.000Z'),
    ).toBe('enviada às 10:30');
  });

  it('uses the actual update time for a sent message', () => {
    expect(
      automationMessageStatusLabel(
        'sent',
        null,
        '2026-12-16T13:30:00.000Z',
        '2026-12-16T14:05:00.000Z',
      ),
    ).toBe('enviada às 11:05');
  });

  it.each([
    ['replanned', 'cancelada: horário alterado'],
    ['rescheduled', 'cancelada: visita remarcada'],
    ['visit_cancelled', 'cancelada: visita cancelada'],
    ['visit_closed', 'cancelada: visita encerrada'],
    ['contact_won', 'cancelada: contato ganhou'],
    ['contact_lost', 'cancelada: contato perdido'],
  ])('labels cancelled reason %s', (reason, expected) => {
    expect(automationMessageStatusLabel('cancelled', reason, '')).toBe(
      expected,
    );
  });
});
