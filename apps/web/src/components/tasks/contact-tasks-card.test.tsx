// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactTasksCard } from './contact-tasks-card';
import type { VisitDialogData } from '@/lib/agenda/page-data';
import type { ContactTaskSummary } from '@/lib/tasks/page-data';
import type { VisitContactOption } from '@/lib/visits/types';

const { refresh, updateTaskStatus } = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateTaskStatus: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  searchTaskContactsAction: vi.fn(),
  saveTaskAction: vi.fn(),
  updateTaskStatusAction: updateTaskStatus,
}));

vi.mock('./task-dialog', () => ({
  TaskDialog: ({
    contact,
    open,
  }: {
    contact?: VisitContactOption;
    open: boolean;
  }) =>
    open ? (
      <div data-contact-id={contact?.id} role="dialog">
        Nova tarefa
      </div>
    ) : null,
}));

const contact: VisitContactOption = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Mariana Costa',
  phone: '+5511994621347',
  modelInterestId: 'product-1',
  assigneeUserId: 'seller-1',
  assigneeName: 'Eduardo Ferreira',
};

const dialogData = {
  canReassign: true,
  currentUserId: 'seller-1',
  profiles: [],
} as unknown as VisitDialogData;

const openTask: ContactTaskSummary['open'][number] = {
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Ligar para confirmar',
  type: 'call',
  origin: 'manual',
  due_at: '2020-01-01T12:00:00.000Z',
  priority: 'high',
  status: 'open',
};

const doneTask: ContactTaskSummary['done'][number] = {
  ...openTask,
  id: '33333333-3333-4333-8333-333333333333',
  title: 'Enviar catálogo',
  status: 'done',
  completed_at: '2020-01-01T13:00:00.000Z',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ContactTasksCard', () => {
  it('shows tasks and marks them complete', async () => {
    const user = userEvent.setup();
    const tasks = { open: [openTask], done: [doneTask] };
    render(
      <ContactTasksCard contact={contact} data={dialogData} tasks={tasks} />,
    );

    expect(screen.getByText('Ligar para confirmar')).not.toBeNull();
    expect(screen.getByText('Enviar catálogo')).not.toBeNull();
    expect(screen.getByText('01/01')).not.toBeNull();
    expect(screen.getByText('Feita')).not.toBeNull();
    expect(screen.getByLabelText('Tarefa atrasada')).not.toBeNull();

    await user.click(
      screen.getByRole('checkbox', {
        name: 'Concluir tarefa: Ligar para confirmar',
      }),
    );

    expect(updateTaskStatus).toHaveBeenCalledWith(openTask.id, 'done');
    expect(refresh).toHaveBeenCalled();
  });

  it('opens a new task dialog fixed to the contact', async () => {
    const user = userEvent.setup();
    render(
      <ContactTasksCard
        contact={contact}
        data={dialogData}
        tasks={{ open: [], done: [] }}
      />,
    );

    expect(screen.getByText('Nenhuma tarefa aberta.')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Nova' }));

    expect(screen.getByRole('dialog').getAttribute('data-contact-id')).toBe(
      contact.id,
    );
  });
});
