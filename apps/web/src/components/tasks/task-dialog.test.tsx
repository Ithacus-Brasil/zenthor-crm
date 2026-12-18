// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TaskDialog } from './task-dialog';
import {
  saveTaskAction,
  searchTaskContactsAction,
} from '@/app/(app)/tarefas/actions';
import type { TaskPageTask } from '@/lib/tasks/page-data';

vi.mock('@/app/(app)/tarefas/actions', () => ({
  searchTaskContactsAction: vi.fn().mockResolvedValue({ contacts: [] }),
  saveTaskAction: vi.fn().mockResolvedValue({ taskId: 'task-1' }),
}));

const profiles = [
  { id: 'seller-1', fullName: 'Eduardo Ferreira' },
  { id: 'seller-2', fullName: 'Ana Lima' },
];
const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;

const cadenceTask: TaskPageTask = {
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Enviar mensagem de follow-up',
  type: 'whatsapp',
  contact_id: '11111111-1111-4111-8111-111111111111',
  assignee_id: 'seller-1',
  due_at: '2026-12-12T16:00:00.000Z',
  priority: 'high',
  status: 'open',
  suggested_message: 'Oi, {name}!',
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
};

afterEach(() => {
  cleanup();
  if (originalScrollIntoView) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: originalScrollIntoView,
    });
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

describe('TaskDialog field permissions', () => {
  it('keeps generated-task identity fields read-only while leaving allowed fields editable', () => {
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={cadenceTask}
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Título *' })).toHaveProperty(
      'readOnly',
      true,
    );
    expect(
      screen.getByRole('radiogroup', { name: 'Tipo' }).closest('fieldset'),
    ).toHaveProperty('disabled', true);
    expect(screen.getByText('Mariana Costa')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull();
    expect(screen.getByLabelText('Vencimento *')).toHaveProperty(
      'disabled',
      false,
    );
    expect(
      screen.getByRole('textbox', { name: 'Mensagem sugerida' }),
    ).toHaveProperty('disabled', false);
    expect(
      screen.getByText(/{time}: horário da próxima visita\./),
    ).not.toBeNull();
  });

  it('locks the assignee selector for a seller without reassign permission', () => {
    render(
      <TaskDialog
        canReassign={false}
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
      />,
    );

    const assignee = screen.getByRole('combobox', { name: 'Responsável' });
    expect(assignee).toHaveProperty('disabled', true);
    expect(assignee.textContent).toContain('Eduardo Ferreira');
  });

  it('preserves the current assignee when editing without reassign permission', () => {
    render(
      <TaskDialog
        canReassign={false}
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={{
          ...cadenceTask,
          origin: 'manual',
          assignee_id: 'seller-2',
          assigneeName: 'Ana Lima',
        }}
      />,
    );

    expect(
      screen.getByRole('combobox', { name: 'Responsável' }).textContent,
    ).toContain('Ana Lima');
  });

  it('keeps an invisible contact unchanged and omits contact_id on edit', async () => {
    const user = userEvent.setup();
    const restrictedTask = {
      ...cadenceTask,
      origin: 'manual' as const,
      contact: null,
    };
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={restrictedTask}
      />,
    );

    expect(screen.getByText('Contato restrito')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Contato restrito' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Remover contato' }),
    ).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Salvar tarefa' }));

    const values = vi.mocked(saveTaskAction).mock.calls.at(-1)?.[1] as
      Record<string, unknown> | undefined;
    expect(values).not.toHaveProperty('contactId');
  });

  it('allows removing a restricted contact when editing a task', async () => {
    const user = userEvent.setup();
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={{
          ...cadenceTask,
          origin: 'manual',
          contact: null,
        }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Remover contato' }));
    await user.click(screen.getByRole('button', { name: 'Salvar tarefa' }));

    expect(saveTaskAction).toHaveBeenLastCalledWith(
      cadenceTask.id,
      expect.objectContaining({ contactId: null }),
    );
  });

  it('sends contact_id when the selected contact changes during edit', async () => {
    const user = userEvent.setup();
    const newContact = {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Ana Lima',
      phone: '+5511990000000',
      assigneeUserId: 'seller-2',
      assigneeName: 'Ana Lima',
      modelInterestId: 'product-1',
    };
    vi.mocked(searchTaskContactsAction).mockResolvedValue({
      contacts: [newContact],
    });
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={{ ...cadenceTask, origin: 'manual' }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Trocar' }));
    await user.type(screen.getByRole('combobox', { name: 'Contato' }), 'Ana');
    await user.click(await screen.findByRole('option', { name: /Ana Lima/ }));
    await user.click(screen.getByRole('button', { name: 'Salvar tarefa' }));

    expect(saveTaskAction).toHaveBeenLastCalledWith(
      cadenceTask.id,
      expect.objectContaining({ contactId: newContact.id }),
    );
  });

  it('preserves a no-show task time with arbitrary minutes', async () => {
    const user = userEvent.setup();
    const task = {
      ...cadenceTask,
      origin: 'manual' as const,
      due_at: '2026-12-12T13:17:00.000Z',
    };
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
        task={task}
      />,
    );

    const timeSelect = screen.getByRole('combobox', { name: 'Horário' });
    expect(timeSelect.textContent).toContain('10:17');
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    await user.click(timeSelect);
    expect(await screen.findByRole('option', { name: '10:17' })).not.toBeNull();
    expect(screen.getByRole('option', { name: '10:30' })).not.toBeNull();
    expect(screen.queryByRole('option', { name: '10:18' })).toBeNull();
    await user.click(screen.getByRole('option', { name: '10:17' }));
    await user.click(screen.getByRole('button', { name: 'Salvar tarefa' }));

    expect(saveTaskAction).toHaveBeenLastCalledWith(
      task.id,
      expect.objectContaining({ dueTime: '10:17' }),
    );
  });

  it('defaults the assignee to the selected contact owner when permitted', async () => {
    const user = userEvent.setup();
    vi.mocked(searchTaskContactsAction).mockResolvedValue({
      contacts: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Mariana Costa',
          phone: '+5511994621347',
          assigneeUserId: 'seller-2',
          assigneeName: 'Ana Lima',
          modelInterestId: 'product-1',
        },
      ],
    });
    render(
      <TaskDialog
        canReassign
        currentUserId="seller-1"
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        profiles={profiles}
      />,
    );

    await user.type(screen.getByRole('combobox', { name: 'Contato' }), 'Mar');
    const contact = await screen.findByRole('option', {
      name: /Mariana Costa/,
    });
    await user.click(contact);

    expect(
      screen.getByRole('combobox', { name: 'Responsável' }).textContent,
    ).toContain('Ana Lima');
  });
});
