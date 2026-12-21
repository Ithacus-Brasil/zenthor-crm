// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiLogRow } from '@/lib/ai/logs-data';
import { loadMoreAiLogsAction } from '@/app/(app)/ia/logs-actions';
import { AiLogsClient } from './ai-logs-client';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('@/app/(app)/ia/logs-actions', () => ({
  loadMoreAiLogsAction: vi.fn(),
}));

function makeRow(id: string, overrides: Partial<AiLogRow> = {}): AiLogRow {
  return {
    id,
    createdAt: '2026-12-14T13:00:00.000Z',
    mode: 'test',
    conversationId: null,
    contactName: 'Ana',
    customerSaid: 'Oi, tudo bem?',
    aiReplied: 'Olá! +1',
    tools: ['get_inventory'],
    handoffReason: 'qualified',
    costUsd: 0.0004,
    error: null,
    systemPrompt: 'Prompt completo da loja',
    history: [
      { role: 'user', content: 'Oi, tudo bem?' },
      { role: 'assistant', content: 'Olá!' },
    ],
    messages: ['Olá!', 'Como posso ajudar?'],
    notes: ['Regra usada'],
    plan: null,
    dropped: [{ text: 'Frase removida', reason: 'filler' }],
    toolCalls: [
      {
        name: 'get_inventory',
        arguments: { model: null },
        result: [{ label: 'ZTX' }],
      },
    ],
    handoff: { reason: 'qualified', qualificationComplete: true },
    inputTokens: 100,
    cachedInputTokens: 20,
    outputTokens: 30,
    latencyMs: 450,
    rounds: 2,
    ...overrides,
  };
}

const summary = {
  responseCount: 12,
  testCount: 3,
  costUsd: 0.0012,
  unpricedCalls: 1,
};

describe('AiLogsClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => cleanup());

  it('filters by source and renders the monthly summary and rows', async () => {
    const user = userEvent.setup();
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[makeRow('turn-1')]}
        summary={summary}
      />,
    );

    expect(
      screen.getByText(
        'Este mês: 12 respostas · US$ 0,0012 · 3 testes · 1 chamadas sem preço',
      ),
    ).toBeTruthy();
    expect(screen.getByText('14/12 10:00')).toBeTruthy();
    expect(screen.getByText('US$ 0,0004')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Teste' }));
    expect(mocks.push).toHaveBeenCalledWith('/ia/registros?origem=teste');
  });

  it('opens the detail sheet with messages, notes, tools and token details', async () => {
    const user = userEvent.setup();
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[makeRow('turn-1')]}
        summary={summary}
      />,
    );

    await user.click(screen.getByText('Oi, tudo bem?'));
    expect(await screen.findByText('Prompt completo da loja')).toBeTruthy();
    expect(screen.queryByText(/system:\s*Prompt completo da loja/)).toBeNull();
    expect(screen.getByText('Regra usada')).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
    expect(screen.getByText('ZTX', { exact: false })).toBeTruthy();

    await user.click(screen.getByText('Prompt do sistema'));
    expect(screen.getByText('Histórico enviado')).toBeTruthy();
    expect(screen.getByText('Chamadas de ferramenta')).toBeTruthy();
  });

  it('shows localized reasoning instead of notes when a plan exists', async () => {
    const user = userEvent.setup();
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[
          makeRow('turn-plan', {
            notes: ['Nota v1 não exibida'],
            plan: {
              customer_wants: 'saber sobre a garantia',
              open_customer_questions: [],
              goal_now: 'qualify',
              ask_slot: 'city',
              ask_style: 'rephrase',
              faq_used: '2',
              why: 'A pergunta sobre a cidade foi reformulada.',
            },
          }),
        ]}
        summary={summary}
      />,
    );

    await user.click(screen.getByText('Oi, tudo bem?'));

    expect(await screen.findByText('Raciocínio')).toBeTruthy();
    expect(screen.getByText('Cliente quer:', { exact: false })).toBeTruthy();
    expect(screen.getByText('saber sobre a garantia')).toBeTruthy();
    expect(screen.getByText('qualificar')).toBeTruthy();
    expect(screen.getByText('cidade (reformulada)')).toBeTruthy();
    const faqLabel = screen.getByText('FAQ usada:');
    expect(faqLabel.parentElement?.textContent).toContain('2');
    expect(
      screen.getByText('A pergunta sobre a cidade foi reformulada.'),
    ).toBeTruthy();
    expect(screen.queryByText('Notas')).toBeNull();
    expect(screen.queryByText('Nota v1 não exibida')).toBeNull();
  });

  it('does not consume Enter on a nested conversation link', () => {
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[
          makeRow('turn-1', {
            mode: 'live',
            conversationId: 'conversation-1',
          }),
        ]}
        summary={summary}
      />,
    );

    const link = screen.getByRole('link', { name: 'Ana' });
    link.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(link, event);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByText('Prompt completo da loja')).toBeNull();
  });

  it('appends keyset pages with Carregar mais', async () => {
    vi.mocked(loadMoreAiLogsAction).mockResolvedValue({
      rows: [makeRow('turn-2', { customerSaid: 'Outra mensagem' })],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={{
          createdAt: '2026-12-14T12:00:00.000Z',
          id: '00000000-0000-4000-8000-000000000002',
        }}
        initialRows={[makeRow('turn-1')]}
        summary={summary}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() =>
      expect(screen.getByText('Outra mensagem')).toBeTruthy(),
    );
    expect(loadMoreAiLogsAction).toHaveBeenCalledWith({
      filter: 'todos',
      cursor: {
        createdAt: '2026-12-14T12:00:00.000Z',
        id: '00000000-0000-4000-8000-000000000002',
      },
    });
  });

  it('tags test turns and errors and groups the source filters', () => {
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[makeRow('turn-1', { error: 'provider_error' })]}
        summary={summary}
      />,
    );

    expect(
      screen.getByRole('group', { name: 'Origem' }).querySelectorAll('button'),
    ).toHaveLength(3);
    expect(screen.getByText('provider_error').getAttribute('data-slot')).toBe(
      'tag',
    );
    const row = screen.getByText('Oi, tudo bem?').closest('tr');
    expect(row?.querySelector('[data-slot="tag"]')?.textContent).toBe('Teste');
  });

  it('shows the exact empty state', () => {
    render(
      <AiLogsClient
        filter="todos"
        initialCursor={null}
        initialRows={[]}
        summary={summary}
      />,
    );

    expect(
      screen.getByText(
        'Nenhum registro ainda. As respostas da IA e os testes aparecem aqui.',
      ),
    ).toBeTruthy();
  });
});
