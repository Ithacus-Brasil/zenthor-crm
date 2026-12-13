// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TasksClient } from './tasks-client';
import type { TaskPageData, TaskPageTask } from '@/lib/tasks/page-data';

const { push, refresh, removeChannel, updateTaskStatus, channel, navigation } =
  vi.hoisted(() => {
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
}));

vi.mock('./task-dialog', () => ({
  TaskDialog: () => null,
}));

vi.mock('@/components/visits/visit-details', () => ({
  VisitDetails: () => null,
}));

vi.mock('@/components/visits/visit-dialog', () => ({
  VisitDialog: () => null,
}));

vi.mock('@/components/pipeline/lost-dialog', () => ({
  LostDialog: () => null,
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
    contact: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Mariana Costa',
      phone: '+5511994621347',
      modelId: 'product-1',
      modelName: 'Zenthor ZTX Pro',
      stageId: 'stage-1',
      stageName: 'Em negociação',
      stageEnteredAt: '2026-12-01T12:00:00.000Z',
      assigneeKind: 'user',
      assigneeId: 'seller-1',
      assigneeName: 'Eduardo Ferreira',
      conversationId: '33333333-3333-4333-8333-333333333333',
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

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  navigation.search = '';
});

describe('TasksClient', () => {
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
    const task = makeTask();
    navigation.search = `?tarefa=${task.id}`;
    render(<TasksClient data={makeData({ selectedTask: task })} />);

    expect(
      screen.getByRole('heading', { name: 'Mensagem sugerida' }),
    ).not.toBeNull();
    expect(
      screen.getByText('Oi, Mariana! Separei a Zenthor ZTX Pro.'),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'Modelo de texto. Nome e modelo são preenchidos sozinhos. Você pode editar antes de enviar.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', {
        name: 'Marcar como perdido (parou de responder)',
      }),
    ).not.toBeNull();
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
