import { describe, expect, it } from 'vitest';
import { parseNotificationItem } from './types';

describe('parseNotificationItem', () => {
  it('parses the ai_budget notification type', () => {
    expect(
      parseNotificationItem({
        id: '00000000-0000-4000-8000-000000000501',
        type: 'ai_budget',
        title: 'IA usou 80% do limite mensal',
        body: 'US$ 24,10 de US$ 30,00',
        link: '/painel',
        created_at: '2026-12-16T12:00:00Z',
        read_at: null,
      }),
    ).toMatchObject({
      type: 'ai_budget',
      link: '/painel',
    });
  });

  it('parses the worker_down notification type', () => {
    expect(
      parseNotificationItem({
        id: '00000000-0000-4000-8000-000000000502',
        type: 'worker_down',
        title: 'Servidor de mensagens parado',
        body: 'Sem sinal do servidor desde 11:30 (horário da loja).',
        link: '/ajustes/sistema',
        created_at: '2026-12-17T12:00:00Z',
        read_at: null,
      }),
    ).toMatchObject({
      type: 'worker_down',
      link: '/ajustes/sistema',
    });
  });

  it.each(['workshop', 'handoff_no_reply'] as const)(
    'parses the %s notification type',
    (type) => {
      expect(
        parseNotificationItem({
          id: '00000000-0000-4000-8000-000000000503',
          type,
          title: 'Equipe notificada',
          body: 'A conversa foi encaminhada.',
          link: '/conversas',
          created_at: '2026-12-17T12:00:00Z',
          read_at: null,
        }),
      ).toMatchObject({ type });
    },
  );

  it('rejects unknown notification types', () => {
    expect(
      parseNotificationItem({
        id: '00000000-0000-4000-8000-000000000501',
        type: 'unknown',
        title: 'Unknown',
        body: '',
        link: null,
        created_at: '2026-12-16T12:00:00Z',
        read_at: null,
      }),
    ).toBeNull();
  });
});
