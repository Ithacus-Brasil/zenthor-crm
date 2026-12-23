// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactPanel } from './contact-panel';
import type { OpeningHours } from '@zenthor/core';
import type { ConversationListRow } from '@/lib/conversations/query';
import type {
  ConversationProductOption,
  ConversationStageOption,
  ConversationWorkspaceData,
} from '@/lib/conversations/page-data';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';

const {
  addContactTag,
  removeContactTag,
  updateAssignee,
  updateModel,
  updatePaused,
  updateStage,
  scheduleVisit,
  rescheduleVisit,
  searchVisitContacts,
  completeTaskFromConversation,
  refresh,
} = vi.hoisted(() => ({
  completeTaskFromConversation: vi.fn(),
  addContactTag: vi.fn(),
  removeContactTag: vi.fn(),
  updateAssignee: vi.fn(),
  updateModel: vi.fn(),
  updatePaused: vi.fn(),
  updateStage: vi.fn(),
  scheduleVisit: vi.fn(),
  rescheduleVisit: vi.fn(),
  searchVisitContacts: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  addContactNoteAction: vi.fn(),
  addContactTagAction: addContactTag,
  removeContactTagAction: removeContactTag,
  updateContactAssigneeAction: updateAssignee,
  updateContactModelInterestAction: updateModel,
  updateContactAutomationsPausedAction: updatePaused,
  updateContactStageAction: updateStage,
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  completeTaskFromConversationAction: completeTaskFromConversation,
  searchTaskContactsAction: vi.fn(),
  saveTaskAction: vi.fn(),
}));

vi.mock('@/app/(app)/agenda/actions', () => ({
  cancelVisitAction: vi.fn(),
  confirmVisitAction: vi.fn(),
  markVisitAttendedAction: vi.fn(),
  markVisitNoShowAction: vi.fn(),
  rescheduleVisitAction: rescheduleVisit,
  scheduleVisitAction: scheduleVisit,
  searchVisitContactsAction: searchVisitContacts,
}));

vi.mock('@/components/pipeline/lost-dialog', () => ({
  LostDialog: ({
    open,
    onSuccess,
  }: {
    open: boolean;
    onSuccess: (reasonId: string) => void;
  }) =>
    open ? (
      <div aria-label="Lost dialog" role="dialog">
        <button onClick={() => onSuccess('reason-price')} type="button">
          Confirmar perda
        </button>
      </div>
    ) : null,
}));

vi.mock('@/components/pipeline/won-dialog', async () => {
  const { useState } = await import('react');

  return {
    WonDialog: ({
      contact,
      onSuccess,
      open,
      products,
    }: {
      contact: { modelId: string | null };
      onSuccess: (dateLabel: string, soldThisMonth: boolean) => void;
      open: boolean;
      products: ConversationProductOption[];
    }) => {
      const [initialProductId] = useState(contact.modelId ?? '');
      if (!open) return null;
      const selectedProduct = products.find(
        ({ id }) => id === initialProductId,
      );
      return (
        <div aria-label="Won dialog" role="dialog">
          <span data-testid="won-dialog-model">
            {selectedProduct
              ? `${selectedProduct.brand} ${selectedProduct.model} ${selectedProduct.version ?? ''}`.trim()
              : 'Nenhum'}
          </span>
          <button onClick={() => onSuccess('Hoje', true)} type="button">
            Confirmar ganho
          </button>
        </div>
      );
    },
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  refresh.mockReset();
});

const row = {
  id: 'conversation-1',
  contact_id: 'contact-1',
  inbox: 'sales',
  unread_count: 0,
  ai_paused: false,
  contact: {
    id: 'contact-1',
    name: 'Mariana',
    phone_e164: '+5511999001008',
    city: null,
    created_at: '2026-12-12T20:00:00.000Z',
    stage_id: null,
    assignee_kind: 'none',
    assignee_user_id: null,
    source_type: null,
    model_interest_id: null,
    opt_out: false,
    automations_paused: false,
    stage: null,
    assignee: null,
    model: null,
    tags: [{ id: 'tag-1', name: 'Prioridade', color: '#123456' }],
  },
} as unknown as ConversationListRow;

const panelStages: ConversationStageOption[] = [
  {
    id: 'stage-1',
    name: 'Contato',
    phase: 'presales',
    position: 1,
    system_kind: 'new_lead',
  },
];

const panelProducts: ConversationProductOption[] = [
  {
    id: 'product-1',
    brand: 'Zenthor',
    model: 'ZTX',
    version: 'Pro',
    price: 18990,
    variants: [{ id: 'variant-1', color: 'Preto', quantity: 2 }],
  },
  {
    id: 'product-2',
    brand: 'Zenthor',
    model: 'ZTX',
    version: 'Sport',
    price: 20990,
    variants: [{ id: 'variant-2', color: 'Azul', quantity: 1 }],
  },
];

const visitHours: OpeningHours = [
  { weekday: 0, opensAt: null, closesAt: null, closed: true },
  { weekday: 1, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 2, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 3, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 4, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 5, opensAt: '08:00', closesAt: '18:00', closed: false },
  { weekday: 6, opensAt: '08:00', closesAt: '12:00', closed: false },
];

const visitDialogData: VisitDialogData = {
  canReassign: true,
  canScheduleUnassigned: true,
  currentUserId: 'user-1',
  holidays: [],
  hours: visitHours,
  m5At: '08:00',
  m5Enabled: true,
  profiles: [{ id: 'user-1', fullName: 'Ana' }],
  products: panelProducts.map(({ id, brand, model, version }) => ({
    id,
    brand,
    model,
    version,
  })),
};

type PanelRenderOptions = {
  conversation?: ConversationListRow;
  openTasks?: ConversationWorkspaceData['selectedOpenTasks'] | null;
  scheduledVisit?: AgendaVisit | null;
  canClaim?: boolean;
  canReassign?: boolean;
  stages?: ConversationStageOption[];
  products?: ConversationProductOption[];
  visitDialogData?: VisitDialogData;
  onContactUpdated?: () => void;
};

function panelElement({
  conversation = row,
  openTasks = null,
  canClaim = false,
  scheduledVisit = null,
  canReassign = true,
  stages = panelStages,
  products = panelProducts,
  visitDialogData: data = visitDialogData,
  onContactUpdated = vi.fn(),
}: PanelRenderOptions = {}) {
  return (
    <ContactPanel
      canClaim={canClaim}
      canReassign={canReassign}
      conversation={conversation}
      currentUserId={data.currentUserId}
      openTasks={openTasks}
      scheduledVisit={scheduledVisit}
      visitDialogData={data}
      onContactUpdated={onContactUpdated}
      products={products}
      lostReasons={[
        {
          id: 'reason-price',
          label: 'Preço',
          system_kind: 'price',
          recovery_delay_days: 30,
          position: 1,
        },
      ]}
      profiles={[{ id: 'user-1', full_name: 'Ana' }]}
      stages={stages}
      tags={[
        { id: 'tag-1', name: 'Prioridade', color: '#123456' },
        { id: 'tag-2', name: 'Retorno', color: '#654321' },
      ]}
    />
  );
}

function renderPanel(options: PanelRenderOptions = {}) {
  const onContactUpdated = vi.fn();
  const view = render(panelElement({ ...options, onContactUpdated }));
  return Object.assign(onContactUpdated, { rerender: view.rerender });
}

describe('ContactPanel', () => {
  it('renders editable fields and removable tags in a compact layout', () => {
    renderPanel();

    expect(screen.getByRole('combobox', { name: 'Etapa' })).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Modelo' })).not.toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Responsável' }),
    ).not.toBeNull();
    expect(screen.getByText('Funil')).not.toBeNull();
    expect(screen.getByText('Origem')).not.toBeNull();
    expect(screen.getByText('Prioridade')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Remover etiqueta: Prioridade' }),
    ).not.toBeNull();
  });

  it('shows the paused-automations switch and badge for a paused contact', () => {
    const conversation = {
      ...row,
      contact: { ...row.contact, automations_paused: true },
    } as unknown as ConversationListRow;
    renderPanel({ conversation });

    expect(
      screen.getByRole('switch', { name: 'Pausar mensagens automáticas' }),
    ).not.toBeNull();
    expect(screen.getByText('Automações pausadas')).not.toBeNull();
  });

  it('opens a fixed-contact visit dialog from the contact panel', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(screen.getByRole('button', { name: 'Agendar visita' }));

    expect(
      screen.getByRole('heading', { name: 'Agendar visita' }),
    ).not.toBeNull();
    expect(
      within(screen.getByRole('dialog')).getByText('Mariana · (11) 99900-1008'),
    ).not.toBeNull();
    expect(
      within(screen.getByRole('dialog')).queryByText('Contato *'),
    ).toBeNull();
  });

  it('hides visit scheduling for an unassigned contact without claim access', () => {
    renderPanel({ canClaim: false, canReassign: false });

    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });

  it('allows visit scheduling for an unassigned AI contact with claim access', () => {
    const conversation = {
      ...row,
      contact: {
        ...row.contact,
        assignee_kind: 'ai',
        assignee_user_id: null,
      },
    } as unknown as ConversationListRow;
    renderPanel({ canClaim: true, canReassign: false, conversation });

    expect(
      screen.getByRole('button', { name: 'Agendar visita' }),
    ).not.toBeNull();
  });

  it('opens visit details from the scheduled-visit line', async () => {
    const visit = {
      id: 'visit-1',
      contact_id: 'contact-1',
      seller_id: 'user-1',
      product_id: null,
      starts_at: '2026-12-16T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      cancel_reason: null,
      contact: {
        id: 'contact-1',
        name: 'Mariana',
        phone: '+5511999001008',
        modelInterestId: null,
        assigneeUserId: 'user-1',
        conversationId: 'conversation-1',
      },
      productModel: null,
      sellerName: 'Ana',
      scheduledMessages: [],
    } as unknown as AgendaVisit;
    const user = userEvent.setup();
    renderPanel({ scheduledVisit: visit });

    await user.click(
      screen.getByRole('button', { name: 'Visita: Qua 16/12, 10h' }),
    );

    expect(
      screen.getByRole('heading', { name: 'Detalhes da visita' }),
    ).not.toBeNull();
  });

  it('uses the live contact owner when rescheduling a visit with an inactive seller', async () => {
    const visit = {
      id: 'visit-1',
      contact_id: 'contact-1',
      seller_id: 'inactive-seller',
      product_id: null,
      starts_at: '2026-12-16T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: null,
      cancel_reason: null,
      contact: {
        id: 'contact-1',
        name: 'Mariana',
        phone: '+5511999001008',
        modelInterestId: null,
        assigneeUserId: 'user-1',
        assigneeName: 'Ana antiga',
        conversationId: 'conversation-1',
      },
      productModel: null,
      sellerName: 'Pedro Inativo',
      scheduledMessages: [],
    } satisfies AgendaVisit;
    const conversation = {
      ...row,
      contact: {
        ...row.contact,
        assignee_kind: 'user',
        assignee_user_id: 'user-2',
        assignee: { id: 'user-2', full_name: 'Paulo' },
      },
    } as unknown as ConversationListRow;
    const user = userEvent.setup();
    renderPanel({
      conversation,
      scheduledVisit: visit,
      visitDialogData: {
        ...visitDialogData,
        profiles: [
          { id: 'user-1', fullName: 'Ana' },
          { id: 'user-2', fullName: 'Paulo' },
        ],
      },
    });

    await user.click(
      screen.getByRole('button', { name: 'Visita: Qua 16/12, 10h' }),
    );
    await user.click(screen.getByRole('button', { name: 'Remarcar' }));

    expect(
      screen.getByRole('combobox', { name: 'Vendedor' }).textContent,
    ).toContain('Paulo');
  });

  it('keeps the current terminal stage selectable and hides the other one', async () => {
    const conversation = {
      ...row,
      contact: {
        ...row.contact,
        stage_id: 'stage-lost',
      },
    } as unknown as ConversationListRow;
    renderPanel({
      conversation,
      stages: [
        {
          id: 'stage-1',
          name: 'Contato',
          phase: 'presales',
          position: 1,
          system_kind: 'new_lead',
        },
        {
          id: 'stage-won',
          name: 'Ganho',
          phase: 'sales',
          position: 8,
          system_kind: 'won',
        },
        {
          id: 'stage-lost',
          name: 'Perdido',
          phase: 'sales',
          position: 9,
          system_kind: 'lost',
        },
      ],
    });
    const user = userEvent.setup();
    const trigger = screen.getByRole('combobox', { name: 'Etapa' });

    expect(trigger.textContent).toContain('Perdido');
    await user.click(trigger);

    expect(screen.getByRole('option', { name: 'Contato' })).not.toBeNull();
    expect(screen.queryByRole('option', { name: 'Ganho' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Perdido' })).not.toBeNull();

    updateStage.mockResolvedValue({ ok: true });
    await user.click(screen.getByRole('option', { name: 'Contato' }));

    expect(trigger.textContent).toContain('Contato');
  });

  it('saves a stage change and refreshes the conversation workspace', async () => {
    updateStage.mockResolvedValue({ ok: true });
    const onContactUpdated = renderPanel();
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: 'Etapa' }));
    await user.click(screen.getByRole('option', { name: 'Contato' }));

    await waitFor(() => {
      expect(updateStage).toHaveBeenCalledWith(
        'contact-1',
        null,
        expect.any(FormData),
      );
      expect(onContactUpdated).toHaveBeenCalledOnce();
    });
  });

  it('lets a user with contacts.claim claim an unassigned contact', async () => {
    updateAssignee.mockResolvedValue({ ok: true });
    const onContactUpdated = renderPanel({
      canReassign: false,
      canClaim: true,
    });
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Assumir contato' }));

    await waitFor(() => {
      expect(updateAssignee).toHaveBeenCalledWith(
        'contact-1',
        null,
        expect.any(FormData),
      );
      expect(onContactUpdated).toHaveBeenCalledOnce();
    });
  });

  it('hides the claim control when the user lacks claim permission', () => {
    renderPanel({ canReassign: false, canClaim: false });

    expect(
      screen.queryByRole('button', { name: 'Assumir contato' }),
    ).toBeNull();
  });

  it('updates model interest and refreshes the conversation workspace', async () => {
    updateModel.mockResolvedValue({ ok: true });
    const onContactUpdated = renderPanel();
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: 'Modelo' }));
    await user.click(screen.getByRole('option', { name: 'Zenthor ZTX Pro' }));

    await waitFor(() => {
      expect(updateModel).toHaveBeenCalledWith(
        'contact-1',
        null,
        expect.any(FormData),
      );
      expect(onContactUpdated).toHaveBeenCalledOnce();
    });
  });

  it('preselects the refreshed model when opening the Won dialog', async () => {
    updateModel.mockResolvedValue({ ok: true });
    const initialConversation = {
      ...row,
      contact: {
        ...row.contact,
        model_interest_id: 'product-1',
        model: {
          id: 'product-1',
          brand: 'Zenthor',
          model: 'ZTX',
          version: 'Pro',
        },
      },
    } as unknown as ConversationListRow;
    const onContactUpdated = renderPanel({
      conversation: initialConversation,
    });
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: 'Modelo' }));
    await user.click(screen.getByRole('option', { name: 'Zenthor ZTX Sport' }));
    await waitFor(() => {
      expect(updateModel).toHaveBeenCalledWith(
        'contact-1',
        null,
        expect.any(FormData),
      );
    });
    expect(updateModel.mock.calls[0]?.[2].get('model_interest_id')).toBe(
      'product-2',
    );

    const updatedConversation = {
      ...initialConversation,
      contact: {
        ...initialConversation.contact,
        model_interest_id: 'product-2',
        model: {
          id: 'product-2',
          brand: 'Zenthor',
          model: 'ZTX',
          version: 'Sport',
        },
      },
    } as unknown as ConversationListRow;
    onContactUpdated.rerender(
      panelElement({
        conversation: updatedConversation,
        onContactUpdated,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Ganho' }));

    expect(screen.getByTestId('won-dialog-model').textContent).toBe(
      'Zenthor ZTX Sport',
    );
  });

  it('clears stage and model through the existing actions', async () => {
    updateStage.mockResolvedValue({ ok: true });
    updateModel.mockResolvedValue({ ok: true });
    const conversation = {
      ...row,
      contact: {
        ...row.contact,
        stage_id: 'stage-1',
        stage: { id: 'stage-1', name: 'Contato', phase: 'presales' },
        model_interest_id: 'product-1',
        model: {
          id: 'product-1',
          brand: 'Zenthor',
          model: 'ZTX',
          version: 'Pro',
        },
      },
    } as unknown as ConversationListRow;
    renderPanel({ conversation });
    const user = userEvent.setup();

    await user.click(screen.getByRole('combobox', { name: 'Etapa' }));
    await user.click(screen.getByRole('option', { name: 'Fora do pipeline' }));
    await user.click(screen.getByRole('combobox', { name: 'Modelo' }));
    await user.click(screen.getByRole('option', { name: 'Nenhum' }));

    await waitFor(() => {
      expect(updateStage).toHaveBeenCalledOnce();
      expect(updateStage.mock.calls[0]?.[2].get('stage_id')).toBe('');
      expect(updateModel).toHaveBeenCalledOnce();
      expect(updateModel.mock.calls[0]?.[2].get('model_interest_id')).toBe('');
    });
  });

  it('adds a tag through the existing contact action', async () => {
    addContactTag.mockResolvedValue({ ok: true });
    const onContactUpdated = renderPanel();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: '+ Etiqueta' }));
    await user.click(screen.getByRole('button', { name: 'Retorno' }));

    await waitFor(() => {
      expect(addContactTag).toHaveBeenCalledWith(
        'contact-1',
        null,
        expect.any(FormData),
      );
      expect(onContactUpdated).toHaveBeenCalledOnce();
    });
  });

  it('opens and completes the Lost dialog from the panel', async () => {
    const onContactUpdated = renderPanel();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Perdido' }));
    expect(screen.getByRole('dialog', { name: 'Lost dialog' })).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Confirmar perda' }));

    await waitFor(() => {
      expect(onContactUpdated).toHaveBeenCalledOnce();
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it('opens and completes the Won dialog from the panel', async () => {
    const onContactUpdated = renderPanel();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Ganho' }));
    expect(screen.getByRole('dialog', { name: 'Won dialog' })).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Confirmar ganho' }));

    await waitFor(() => {
      expect(onContactUpdated).toHaveBeenCalledOnce();
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it('shows outcome actions according to the terminal stage', () => {
    const lostConversation = {
      ...row,
      contact: {
        ...row.contact,
        stage_id: 'stage-lost',
        stage: {
          id: 'stage-lost',
          name: 'Perdido',
          phase: 'sales',
          system_kind: 'lost',
        },
      },
    } as unknown as ConversationListRow;
    renderPanel({
      conversation: lostConversation,
      stages: [
        {
          id: 'stage-1',
          name: 'Contato',
          phase: 'presales',
          position: 1,
          system_kind: 'new_lead',
        },
        {
          id: 'stage-won',
          name: 'Ganho',
          phase: 'sales',
          position: 8,
          system_kind: 'won',
        },
        {
          id: 'stage-lost',
          name: 'Perdido',
          phase: 'sales',
          position: 9,
          system_kind: 'lost',
        },
      ],
    });

    expect(screen.queryByRole('button', { name: 'Perdido' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ganho' })).not.toBeNull();

    cleanup();
    const wonConversation = {
      ...row,
      contact: {
        ...row.contact,
        stage_id: 'stage-won',
        stage: {
          id: 'stage-won',
          name: 'Ganho',
          phase: 'sales',
          system_kind: 'won',
        },
      },
    } as unknown as ConversationListRow;
    renderPanel({ conversation: wonConversation });

    expect(screen.queryByRole('button', { name: 'Perdido' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ganho' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });

  it('keeps an assigned seller read-only in the panel', () => {
    const assignedConversation = {
      ...row,
      contact: {
        ...row.contact,
        assignee_kind: 'user',
        assignee_user_id: 'user-1',
        assignee: { id: 'user-1', full_name: 'Ana' },
      },
    } as unknown as ConversationListRow;
    renderPanel({
      conversation: assignedConversation,
      canReassign: false,
      canClaim: true,
    });

    expect(screen.queryByRole('combobox', { name: 'Responsável' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Assumir contato' }),
    ).toBeNull();
    expect(screen.getByText('Ana')).not.toBeNull();
  });

  describe('open tasks', () => {
    const openTasks: ConversationWorkspaceData['selectedOpenTasks'] = [
      {
        id: 'task-1',
        title: 'Separar a moto para o test ride',
        type: 'other',
        dueAt: '2026-12-14T13:00:00.000Z',
        priority: 'normal',
        assigneeId: 'user-1',
        overdue: true,
      },
      {
        id: 'task-2',
        title: 'Enviar localização da loja',
        type: 'whatsapp',
        dueAt: '2026-12-30T13:00:00.000Z',
        priority: 'normal',
        assigneeId: 'user-1',
        overdue: false,
      },
    ];

    it('hides the tasks section when no task data belongs to the contact', () => {
      renderPanel({ openTasks: null });

      expect(screen.queryByRole('heading', { name: 'Tarefas' })).toBeNull();
    });

    it('shows an empty message when the contact has no open tasks', () => {
      renderPanel({ openTasks: [] });

      expect(screen.getByRole('heading', { name: 'Tarefas' })).not.toBeNull();
      expect(screen.getByText('Nenhuma tarefa aberta.')).not.toBeNull();
    });

    it('lists open tasks with their due date and flags overdue ones', () => {
      renderPanel({ openTasks });

      expect(
        screen.getByRole('checkbox', {
          name: 'Concluir tarefa: Separar a moto para o test ride',
        }),
      ).not.toBeNull();
      expect(screen.getByText('Atrasada · 14/12, 10:00')).not.toBeNull();
      expect(screen.getByText('30/12, 10:00')).not.toBeNull();
    });

    it('completes a task from the conversation and refreshes the page', async () => {
      completeTaskFromConversation.mockResolvedValue({ ok: true });
      renderPanel({ openTasks });

      await userEvent.click(
        screen.getByRole('checkbox', {
          name: 'Concluir tarefa: Enviar localização da loja',
        }),
      );

      await waitFor(() =>
        expect(completeTaskFromConversation).toHaveBeenCalledWith(
          'task-2',
          'conversation-1',
        ),
      );
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(
        screen.queryByRole('checkbox', {
          name: 'Concluir tarefa: Enviar localização da loja',
        }),
      ).toBeNull();
      expect(screen.getByText('Enviar localização da loja')).not.toBeNull();
    });

    it('keeps the task open when completing fails', async () => {
      completeTaskFromConversation.mockResolvedValue({
        error: 'A tarefa não corresponde a esta conversa.',
      });
      renderPanel({ openTasks });

      await userEvent.click(
        screen.getByRole('checkbox', {
          name: 'Concluir tarefa: Enviar localização da loja',
        }),
      );

      await waitFor(() =>
        expect(completeTaskFromConversation).toHaveBeenCalled(),
      );
      expect(refresh).not.toHaveBeenCalled();
      expect(
        screen.getByRole('checkbox', {
          name: 'Concluir tarefa: Enviar localização da loja',
        }),
      ).not.toBeNull();
    });
  });
});
