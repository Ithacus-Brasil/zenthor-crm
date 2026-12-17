// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TasksClient } from './tasks-client';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { TaskPageData, TaskPageTask } from '@/lib/tasks/page-data';

const {
  push,
  refresh,
  removeChannel,
  updateTaskStatus,
  updateTaskStatuses,
  channel,
  navigation,
} = vi.hoisted(() => {
  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(),
  };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);
  return {
    push: vi.fn(),
    refresh: vi.fn(),
    removeChannel: vi.fn().mockResolvedValue(undefined),
    updateTaskStatus: vi.fn().mockResolvedValue({ ok: true }),
    updateTaskStatuses: vi.fn().mockResolvedValue({ ok: true, updatedIds: [] }),
    channel,
    navigation: { search: '' },
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: vi.fn(() => channel),
    removeChannel,
  }),
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  updateTaskStatusAction: updateTaskStatus,
  updateTaskStatusesAction: updateTaskStatuses,
}));

vi.mock('./task-dialog', () => ({
  TaskDialog: ({
    open,
    task,
  }: {
    open: boolean;
    task?: TaskPageTask | null;
  }) =>
    open ? (
      <div data-testid="task-dialog">{task?.title ?? 'Nova tarefa'}</div>
    ) : null,
}));

vi.mock('@/components/visits/visit-details', () => ({
  VisitDetails: () => null,
}));

vi.mock('@/components/visits/visit-dialog', () => ({
  VisitDialog: () => null,
}));

vi.mock('@/components/pipeline/lost-dialog', () => ({
  LostDialog: ({
    initialReasonId,
    open,
  }: {
    initialReasonId?: string;
    open: boolean;
  }) =>
    open ? (
      <div data-reason-id={initialReasonId} role="dialog">
        Lost dialog
      </div>
    ) : null,
}));

function makeTask(overrides: Partial<TaskPageTask> = {}): TaskPageTask {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Enviar mensagem de follow-up',
    type: 'whatsapp',
    contact_id: '11111111-1111-4111-8111-111111111111',
    assignee_id: 'seller-1',
    due_at: '2026-12-12T16:00:00.000Z',
    priority: 'high',
    status: 'open',
    suggested_message: 'Oi, {name}! Separei a {model}.',
    origin: 'cadence',
    completed_at: null,
    variant_id: null,
    variant: null,
    isDemo: false,
    isFinalCadenceStep: false,
    contact: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Mariana Costa',
      phone: '+5511994621347',
      modelId: 'product-1',
      modelName: 'Zenthor ZTX Pro',
      modelLabel: 'ZTX Pro',
      stageId: 'stage-1',
      stageName: 'Em negociação',
      stageEnteredAt: '2026-12-01T12:00:00.000Z',
      lostAt: null,
      assigneeKind: 'user',
      assigneeId: 'seller-1',
      assigneeName: 'Eduardo Ferreira',
      conversationId: '33333333-3333-4333-8333-333333333333',
      nextVisitAt: null,
      optOut: false,
    },
    assigneeName: 'Eduardo Ferreira',
    conversationId: '33333333-3333-4333-8333-333333333333',
    ...overrides,
  };
}

function makeData(overrides: Partial<TaskPageData> = {}): TaskPageData {
  const task = makeTask();
  return {
    tasks: [task],
    visits: [],
    visitDialogData: {} as TaskPageData['visitDialogData'],
    selectedTask: null,
    profiles: [{ id: 'seller-1', fullName: 'Eduardo Ferreira' }],
    canReassign: true,
    canViewAll: true,
    currentUserId: 'seller-1',
    currentUserName: 'Eduardo Ferreira',
    scope: 'minhas',
    lostReason: null,
    autoLostDays: 7,
    storeName: 'Zenthor EV',
    ...overrides,
  };
}

function makeBackInStockTask(
  id: string,
  name: string,
  overrides: Partial<TaskPageTask> = {},
): TaskPageTask {
  const contactId = `contact-${id}`;
  const conversationId = `conversation-${id}`;
  return makeTask({
    id,
    title: 'ZTX Branca voltou ao estoque',
    type: 'whatsapp',
    contact_id: contactId,
    assignee_id: 'seller-1',
    origin: 'back_in_stock',
    variant_id: 'variant-1',
    variant: { model: 'ZTX', version: null, color: 'Branca' },
    suggested_message:
      'Oi, {name}! A {model} chegou na {store_name}. Quer conversar?',
    contact: {
      ...makeTask().contact!,
      id: contactId,
      name,
      phone: `+551199000${id.slice(-4)}`,
      conversationId,
    },
    conversationId,
    ...overrides,
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.search = '';
});

describe('TasksClient', () => {
  it.each(['', '?escopo=minhas'])(
    'shows the no-tasks state for the default scope (%s)',
    async (search) => {
      const user = userEvent.setup();
      navigation.search = search;
      render(<TasksClient data={makeData({ tasks: [], visits: [] })} />);

      expect(
        screen.getByRole('heading', { name: 'Nada para hoje' }),
      ).not.toBeNull();
      expect(
        screen.getByText('Nenhuma tarefa pendente. Bom trabalho!'),
      ).not.toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Limpar filtros' }),
      ).toBeNull();

      const emptyState = screen.getByRole('heading', {
        name: 'Nada para hoje',
      }).parentElement;
      await user.click(
        emptyState!.querySelector('button') as HTMLButtonElement,
      );

      expect(screen.getByTestId('task-dialog').textContent).toBe('Nova tarefa');
    },
  );

  it('shows the filtered no-results state for Todas with a clear-filters action', async () => {
    const user = userEvent.setup();
    navigation.search = '?escopo=todas';
    render(
      <TasksClient
        data={makeData({ scope: 'todas', tasks: [], visits: [] })}
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Nenhuma tarefa encontrada' }),
    ).not.toBeNull();
    expect(
      screen.getByText('Nenhuma tarefa corresponde aos filtros selecionados.'),
    ).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    expect(push).toHaveBeenCalledWith('/tarefas');
  });

  it('shows compact counters and pins selected task details to the right', () => {
    const task = makeTask({ isFinalCadenceStep: true });
    navigation.search = `?tarefa=${task.id}`;
    const { container } = render(
      <TasksClient data={makeData({ selectedTask: task })} />,
    );

    const page = container.querySelector('[data-slot="tasks-page"]');
    const counters = container.querySelector('[data-slot="task-counters"]');
    const counter = counters?.firstElementChild as HTMLElement;
    const panel = screen.getByRole('complementary', {
      name: 'Detalhes da tarefa',
    });
    const conversationAction = screen.getByRole('button', {
      name: 'Abrir conversa com a mensagem pronta',
    });
    const cadenceAction = screen.getByRole('button', {
      name: 'Marcar como perdido (parou de responder)',
    });

    expect(page?.className).toContain('lg:pr-task-detail-panel-reserved');
    expect(counters?.className).toContain('gap-2');
    expect(counter.className).toContain('inline-flex');
    expect(panel.className).toContain('fixed');
    expect(panel.className).toContain('right-0');
    expect(panel.className).toContain('h-screen');
    expect(panel.className).toContain('w-task-sidebar');
    expect(panel.className).toContain('border-l');
    expect(conversationAction.className).toContain('w-full');
    expect(cadenceAction.className).toContain('w-full');
  });

  it('places type and priority tags on the metadata line and uses plain default-size actions', () => {
    const task = makeTask();
    const contactTask = makeTask({
      id: '44444444-4444-4444-8444-444444444444',
      title: 'Ligar sobre a entrega',
      type: 'call',
      origin: 'manual',
      suggested_message: null,
    });
    render(<TasksClient data={makeData({ tasks: [task, contactTask] })} />);

    const row = screen.getByRole('button', { name: `Tarefa: ${task.title}` });
    const title = row.querySelector('[data-slot="task-row-title"]');
    const meta = row.querySelector('[data-slot="task-row-meta"]');
    const metaText = meta?.textContent ?? '';
    const messageButton = screen.getByRole('button', {
      name: 'Enviar mensagem',
    });
    const contactLink = screen.getByRole('link', { name: 'Abrir ficha' });

    expect(title?.parentElement).not.toBe(meta);
    expect(metaText.indexOf('Follow-up')).toBeLessThan(
      metaText.indexOf('Alta'),
    );
    expect(metaText).toContain(
      'Mariana Costa · Zenthor ZTX Pro · em negociação',
    );
    expect(messageButton.className).toContain('h-10');
    expect(messageButton.className).toContain('px-4');
    expect(messageButton.querySelector('svg')).toBeNull();
    expect(contactLink.className).toContain('h-10');
    expect(contactLink.className).toContain('px-4');
    expect(contactLink.querySelector('svg')).toBeNull();
  });

  it('shows the demo badge for a demo task without a contact', () => {
    const task = makeTask({
      contact_id: null,
      contact: null,
      conversationId: null,
      isDemo: true,
      origin: 'manual',
      suggested_message: null,
    });

    render(<TasksClient data={makeData({ tasks: [task] })} />);

    const row = screen.getByRole('button', { name: `Tarefa: ${task.title}` });

    expect(row.contains(screen.getByLabelText(ptBR.demoBadge.ariaLabel))).toBe(
      true,
    );
  });

  it.each([
    ['post_visit', 'Retornar após visita', 'Pós-visita'],
    ['no_show', 'Reagendar visita', 'Reagendar'],
  ] as const)(
    'shows the %s origin tag on its task row',
    (origin, title, originLabel) => {
      render(
        <TasksClient
          data={makeData({
            tasks: [makeTask({ origin, title })],
          })}
        />,
      );

      const row = screen.getByRole('button', { name: `Tarefa: ${title}` });
      expect(
        row
          .querySelector('[data-slot="task-row-meta"]')
          ?.textContent?.includes(originLabel),
      ).toBe(true);
    },
  );

  it('selects a suggested-message task from its row action without opening chat', async () => {
    const user = userEvent.setup();
    render(<TasksClient data={makeData()} />);

    await user.click(
      screen.getByRole('button', {
        name: 'Enviar mensagem',
      }),
    );

    expect(push).toHaveBeenCalledWith(
      '/tarefas?tarefa=22222222-2222-4222-8222-222222222222',
    );
    expect(push).not.toHaveBeenCalledWith(
      '/conversas/33333333-3333-4333-8333-333333333333?tarefa=22222222-2222-4222-8222-222222222222',
    );
  });

  it('selects a task when its row is clicked', async () => {
    const user = userEvent.setup();
    const task = makeTask();
    render(<TasksClient data={makeData({ tasks: [task] })} />);

    await user.click(screen.getByText(task.title));

    expect(push).toHaveBeenCalledWith(`/tarefas?tarefa=${task.id}`);
  });

  it('disables the message action with its no-conversation tooltip', () => {
    const task = makeTask({ conversationId: null });
    render(<TasksClient data={makeData({ tasks: [task] })} />);

    const action = screen.getByRole('button', { name: 'Enviar mensagem' });
    expect(action).toHaveProperty('disabled', true);
    expect(action).toHaveProperty('title', 'Contato sem conversa no WhatsApp');
  });

  it('shows the suggested-message panel and the cadence recovery action', () => {
    const task = makeTask({ isFinalCadenceStep: true });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(
      screen.getByRole('heading', { name: 'Mensagem sugerida' }),
    ).not.toBeNull();
    expect(
      screen.getByText('Enviar mensagem de follow-up · Mariana Costa'),
    ).not.toBeNull();
    expect(
      screen.getByText('Oi, Mariana! Separei a Zenthor ZTX Pro.'),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'Modelo de texto "Follow-up de negociação". Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', {
        name: 'Marcar como perdido (parou de responder)',
      }),
    ).not.toBeNull();
  });

  it('shows recovery metadata and the recovery message source', () => {
    const task = makeTask({
      title: 'Retomar contato perdido por preço',
      origin: 'recovery',
      contact: {
        ...makeTask().contact!,
        name: 'Bruna Lopes',
        modelName: 'ZTX',
        modelLabel: 'ZTX',
        stageName: 'Perdido',
        lostAt: '2026-11-11T02:30:00.000Z',
      },
      suggested_message: 'Oi, {name}! Ainda procura a {model}?',
    });
    navigation.search = `?tarefa=${task.id}`;
    render(
      <TasksClient data={makeData({ tasks: [task], selectedTask: task })} />,
    );

    const row = screen.getByRole('button', {
      name: `Tarefa: ${task.title}`,
    });
    expect(
      row.querySelector('[data-slot="task-row-meta"]')?.textContent,
    ).toContain('Bruna Lopes · ZTX · perdida em 10/11');
    expect(
      row.querySelector('[data-slot="task-row-meta"]')?.textContent,
    ).not.toContain('perdido');
    expect(
      screen.getByText(
        'Modelo de texto "Retomada de perdido". Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.',
      ),
    ).not.toBeNull();
  });

  it('shows the back-in-stock message source', () => {
    const task = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555550',
      'Bruna Lopes',
      {
        suggested_message:
          'Oi, {name}! A {model} chegou na {store_name}. Quer conversar?',
      },
    );
    navigation.search = `?tarefa=${task.id}`;
    render(
      <TasksClient data={makeData({ tasks: [task], selectedTask: task })} />,
    );

    expect(
      screen.getByText(
        'Modelo de texto "Volta ao estoque". Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.',
      ),
    ).not.toBeNull();
  });

  it('groups open back-in-stock tasks and opens each contact conversation', async () => {
    const user = userEvent.setup();
    const dueAt = new Date().toISOString();
    const first = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555551',
      'Bruna Lopes',
      { due_at: dueAt },
    );
    const second = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555552',
      'Caio Lima',
      {
        due_at: dueAt,
        contact_id: 'contact-second',
        contact: {
          ...makeTask().contact!,
          id: 'contact-second',
          name: 'Caio Lima',
          phone: '+5511994629999',
          conversationId: null,
        },
        conversationId: null,
      },
    );
    render(<TasksClient data={makeData({ tasks: [first, second] })} />);

    const row = screen.getByRole('button', {
      name: 'Tarefa: ZTX branca voltou ao estoque: avisar 2 clientes',
    });
    expect(
      row.querySelector('[data-slot="task-row-meta"]')?.textContent,
    ).toContain(
      'Volta ao estoque2 clientes perdidos por modelo ou cor indisponível',
    );
    const due = row.querySelector('[data-slot="task-row-due"]');
    expect(due?.textContent).toBe('Hoje');
    expect(due?.className).toContain('text-texto2');
    await user.click(screen.getByRole('button', { name: 'Ver clientes' }));

    expect(
      screen.getByRole('complementary', {
        name: 'Clientes aguardando volta ao estoque',
      }),
    ).not.toBeNull();
    expect(screen.getByText('Bruna Lopes')).not.toBeNull();
    expect(screen.getByText('Caio Lima')).not.toBeNull();
    expect(screen.getByText('+5511994629999')).not.toBeNull();
    const messageButtons = screen.getAllByRole('button', {
      name: 'Enviar mensagem',
    });
    expect(messageButtons[0]).toHaveProperty('disabled', false);
    expect(messageButtons[1]).toHaveProperty('disabled', true);
    expect(messageButtons[1]).toHaveProperty(
      'title',
      'Contato sem conversa no WhatsApp',
    );

    await user.click(messageButtons[0]!);
    expect(push).toHaveBeenCalledWith(
      `/conversas/conversation-${first.id}?tarefa=${first.id}`,
    );
  });

  it('counts grouped tasks as one displayed row in KPIs and sections', () => {
    const now = new Date();
    const dateOffset = (days: number) =>
      new Date(now.getTime() + days * 36 * 60 * 60 * 1000).toISOString();
    const tasks = [
      ...['1', '2'].map((suffix) =>
        makeBackInStockTask(
          `55555555-5555-4555-8555-5555555556${suffix}`,
          `Overdue ${suffix}`,
          {
            due_at: dateOffset(-1),
            variant_id: 'variant-overdue',
            variant: { model: 'ZTX', version: null, color: 'Branca' },
          },
        ),
      ),
      ...['1', '2'].map((suffix) =>
        makeBackInStockTask(
          `55555555-5555-4555-8555-5555555557${suffix}`,
          `Today ${suffix}`,
          {
            due_at: now.toISOString(),
            variant_id: 'variant-today',
            variant: { model: 'ZTX', version: null, color: 'Cinza' },
          },
        ),
      ),
      ...['1', '2'].map((suffix) =>
        makeBackInStockTask(
          `55555555-5555-4555-8555-5555555558${suffix}`,
          `Upcoming ${suffix}`,
          {
            due_at: dateOffset(1),
            variant_id: 'variant-upcoming',
            variant: { model: 'ZTX', version: null, color: 'Preta' },
          },
        ),
      ),
    ];
    const { container } = render(<TasksClient data={makeData({ tasks })} />);
    const counters = container.querySelector('[data-slot="task-counters"]');

    expect(counters?.textContent).toContain('1atrasadas');
    expect(counters?.textContent).toContain('1para hoje');
    expect(counters?.textContent).toContain('1nos próximos 7 dias');
    expect(
      screen.getByRole('heading', { name: /Atrasadas\s*1/ }),
    ).not.toBeNull();
    expect(screen.getByRole('heading', { name: /Hoje\s*1/ })).not.toBeNull();
    expect(
      screen.getByText('Próximos 7 dias').parentElement?.textContent,
    ).toContain('1');

    const overdueRow = screen.getByRole('button', {
      name: 'Tarefa: ZTX branca voltou ao estoque: avisar 2 clientes',
    });
    const overdueDue = overdueRow.querySelector('[data-slot="task-row-due"]');
    expect(overdueDue?.textContent).toMatch(/^Venceu/);
    expect(overdueDue?.className).toContain('text-alerta');
  });

  it('completes and undoes every task in a back-in-stock group', async () => {
    const user = userEvent.setup();
    const first = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555561',
      'Bruna Lopes',
    );
    const second = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555562',
      'Caio Lima',
    );
    updateTaskStatuses
      .mockResolvedValueOnce({
        ok: true,
        updatedIds: [first.id, second.id],
      })
      .mockResolvedValueOnce({
        ok: true,
        updatedIds: [first.id, second.id],
      });
    render(<TasksClient data={makeData({ tasks: [first, second] })} />);

    await user.click(
      screen.getByRole('checkbox', {
        name: 'Concluir tarefa: ZTX branca voltou ao estoque: avisar 2 clientes',
      }),
    );
    await waitFor(() =>
      expect(updateTaskStatuses).toHaveBeenCalledWith(
        [first.id, second.id],
        'done',
      ),
    );
    expect(screen.getByText('Tarefas concluídas')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(updateTaskStatuses).toHaveBeenLastCalledWith(
        [first.id, second.id],
        'open',
      ),
    );
  });

  it('undoes only tasks updated by a partial group completion', async () => {
    const user = userEvent.setup();
    const first = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555561',
      'Bruna Lopes',
    );
    const second = makeBackInStockTask(
      '55555555-5555-4555-8555-555555555562',
      'Caio Lima',
    );
    updateTaskStatuses
      .mockResolvedValueOnce({ ok: true, updatedIds: [first.id] })
      .mockResolvedValueOnce({ ok: true, updatedIds: [first.id] });
    render(<TasksClient data={makeData({ tasks: [first, second] })} />);

    await user.click(
      screen.getByRole('checkbox', {
        name: 'Concluir tarefa: ZTX branca voltou ao estoque: avisar 2 clientes',
      }),
    );
    await waitFor(() =>
      expect(updateTaskStatuses).toHaveBeenCalledWith(
        [first.id, second.id],
        'done',
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        'Algumas tarefas não puderam ser atualizadas',
      ),
    );
    expect(refresh).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(updateTaskStatuses).toHaveBeenLastCalledWith([first.id], 'open'),
    );
  });

  it.each([
    ['post_visit', 'Modelo de texto "Pós-visita".'],
    ['no_show', 'Modelo de texto "Não compareceu".'],
  ] as const)('shows the %s template source line', (origin, sourceLine) => {
    const task = makeTask({
      origin,
      title: origin === 'no_show' ? 'Reagendar visita' : 'Retornar após visita',
      suggested_message: 'Oi, {name}!',
    });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(screen.getByText(new RegExp(sourceLine))).not.toBeNull();
  });

  it('shows the auto-lost note and preselects stopped_responding on the final step', async () => {
    const user = userEvent.setup();
    const task = makeTask({
      title: 'Follow-up 3 de 3 sem resposta',
      priority: 'normal',
      isFinalCadenceStep: true,
    });
    navigation.search = `?tarefa=${task.id}`;
    render(
      <TasksClient
        data={makeData({
          lostReason: {
            id: 'reason-stopped',
            label: 'Parou de responder',
            system_kind: 'stopped_responding',
            recovery_delay_days: 15,
            position: 99,
          },
          autoLostDays: 14,
          selectedTask: task,
        })}
      />,
    );

    expect(
      screen.getByText(
        'Sem resposta 14 dias depois deste último follow-up, o negócio vai sozinho para Perdido, com motivo "Parou de responder".',
      ),
    ).not.toBeNull();
    await user.click(
      screen.getByRole('button', {
        name: 'Marcar como perdido (parou de responder)',
      }),
    );

    expect(screen.getByRole('dialog').getAttribute('data-reason-id')).toBe(
      'reason-stopped',
    );
  });

  it('hides the auto-lost action before the final cadence step', () => {
    const task = makeTask({
      priority: 'high',
      isFinalCadenceStep: false,
    });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(
      screen.queryByRole('button', {
        name: 'Marcar como perdido (parou de responder)',
      }),
    ).toBeNull();
  });

  it('orders the final-step actions and keeps the auto-lost note unboxed', () => {
    const task = makeTask({ isFinalCadenceStep: true });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    const orderedElements = [
      screen.getByRole('button', {
        name: 'Abrir conversa com a mensagem pronta',
      }),
      screen.getByRole('button', {
        name: 'Marcar como perdido (parou de responder)',
      }),
      screen.getByText(/Sem resposta 7 dias depois deste último follow-up/),
      screen.getByRole('button', { name: 'Editar tarefa' }),
    ];

    for (let index = 1; index < orderedElements.length; index += 1) {
      expect(
        orderedElements[index - 1]!.compareDocumentPosition(
          orderedElements[index]!,
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
    }
    expect(orderedElements[2]?.parentElement?.className).not.toContain(
      'rounded-control',
    );
  });

  it.each(['manual', 'post_visit', 'no_show', 'cadence'] as const)(
    'lowercases the stage name for %s task rows',
    (origin) => {
      const task = makeTask({
        origin,
        contact: {
          ...makeTask().contact!,
          stageName: 'Em negociação',
        },
      });
      render(<TasksClient data={makeData({ tasks: [task] })} />);

      const rowMeta = document.querySelector('[data-slot="task-row-meta"]');

      expect(rowMeta?.textContent).toContain('em negociação');
      expect(rowMeta?.textContent).not.toContain('Em negociação');
    },
  );

  it('opens the task editor from the suggested-message panel', async () => {
    const user = userEvent.setup();
    const task = makeTask();
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    await user.click(screen.getByRole('button', { name: 'Editar tarefa' }));

    expect(screen.getByTestId('task-dialog').textContent).toBe(task.title);
  });

  it('resolves the next scheduled visit time in a task preview', () => {
    const task = makeTask({
      suggested_message: 'Sua visita é às {time}.',
      contact: {
        ...makeTask().contact!,
        nextVisitAt: '2026-12-12T13:30:00.000Z',
      },
    });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(screen.getByText('Sua visita é às 10h30.')).not.toBeNull();
  });

  it('offers Reabrir instead of assisted send for a completed suggested task', async () => {
    const user = userEvent.setup();
    const task = makeTask({
      status: 'done',
      completed_at: '2026-12-12T16:00:00.000Z',
    });
    navigation.search = `?tarefa=${task.id}`;
    render(
      <TasksClient data={makeData({ tasks: [task], selectedTask: task })} />,
    );

    expect(
      screen.queryByRole('button', {
        name: 'Abrir conversa com a mensagem pronta',
      }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reabrir' }));
    await waitFor(() =>
      expect(updateTaskStatus).toHaveBeenCalledWith(task.id, 'open'),
    );
  });

  it('does not offer assisted send or Reabrir for a cancelled suggested task', () => {
    const task = makeTask({ status: 'cancelled' });
    navigation.search = `?tarefa=${task.id}`;
    render(
      <TasksClient data={makeData({ tasks: [task], selectedTask: task })} />,
    );

    expect(
      screen.queryByRole('button', {
        name: 'Abrir conversa com a mensagem pronta',
      }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reabrir' })).toBeNull();
  });

  it('shows editable details for a task without a suggested message', () => {
    const task = makeTask({
      suggested_message: null,
      origin: 'manual',
      type: 'call',
    });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(screen.getAllByText('Ligação').length).toBeGreaterThan(0);
    expect(screen.getByText('Prioridade')).not.toBeNull();
    expect(screen.getByText('Status')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Editar/ })).not.toBeNull();
    expect(screen.getByRole('button', { name: /Concluir/ })).not.toBeNull();
    expect(screen.getByRole('button', { name: /Editar/ }).className).toContain(
      'w-full',
    );
    expect(
      screen.getByRole('button', { name: /Concluir/ }).className,
    ).toContain('w-full');
  });

  it('renders a restricted task contact as text without a link', () => {
    const task = makeTask({
      contact: null,
      suggested_message: null,
      origin: 'manual',
      type: 'call',
    });
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(screen.getAllByText('Contato restrito').length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Contato restrito' })).toBeNull();
  });

  it('completes a task from its checkbox and offers a five-second undo action', async () => {
    const user = userEvent.setup();
    const task = makeTask();
    render(<TasksClient data={makeData({ tasks: [task] })} />);

    await user.click(
      screen.getByRole('checkbox', {
        name: `Concluir tarefa: ${task.title}`,
      }),
    );

    await waitFor(() => {
      expect(updateTaskStatus).toHaveBeenCalledWith(task.id, 'done');
      expect(screen.getByRole('status').textContent).toContain('Desfazer');
    });
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));

    expect(updateTaskStatus).toHaveBeenLastCalledWith(task.id, 'open');
  });
});
