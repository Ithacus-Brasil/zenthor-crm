// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpeningHours } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { ContactRecord, ContactStageStepper } from './contact-record';
import type { AgendaVisit, VisitDialogData } from '@/lib/agenda/page-data';
import type { ContactTaskSummary } from '@/lib/tasks/page-data';

const {
  refresh,
  addNote,
  addTag,
  anonymizeContact,
  deleteContact,
  removeTag,
  push,
  updateAssignee,
  updateModel,
  updatePaused,
  updateStage,
  scheduleVisit,
  rescheduleVisit,
  searchVisitContacts,
  notifyError,
  notifySuccess,
} = vi.hoisted(() => ({
  refresh: vi.fn(),
  addNote: vi.fn(),
  addTag: vi.fn(),
  anonymizeContact: vi.fn(),
  deleteContact: vi.fn(),
  removeTag: vi.fn(),
  push: vi.fn(),
  updateAssignee: vi.fn(),
  updateModel: vi.fn(),
  updatePaused: vi.fn(),
  updateStage: vi.fn(),
  scheduleVisit: vi.fn(),
  rescheduleVisit: vi.fn(),
  searchVisitContacts: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  addContactNoteAction: addNote,
  addContactTagAction: addTag,
  anonymizeContactAction: anonymizeContact,
  deleteContactAction: deleteContact,
  removeContactTagAction: removeTag,
  updateContactAction: vi.fn(),
  updateContactAssigneeAction: updateAssignee,
  updateContactModelInterestAction: updateModel,
  updateContactAutomationsPausedAction: updatePaused,
  updateContactStageAction: updateStage,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: notifyError,
    success: notifySuccess,
  },
}));

vi.mock('@/app/(app)/tarefas/actions', () => ({
  searchTaskContactsAction: vi.fn(),
  saveTaskAction: vi.fn(),
  updateTaskStatusAction: vi.fn(),
}));

vi.mock('@/components/tasks/task-dialog', () => ({
  TaskDialog: () => null,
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
  LostDialog: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Lost dialog</div> : null,
}));

vi.mock('@/components/pipeline/won-dialog', async () => {
  const { useState } = await import('react');

  return {
    WonDialog: ({
      contact,
      open,
      products,
    }: {
      contact: { modelId: string | null };
      open: boolean;
      products: {
        id: string;
        brand: string;
        model: string;
        version: string | null;
      }[];
    }) => {
      const [initialProductId] = useState(contact.modelId ?? '');
      if (!open) return null;
      const selectedProduct = products.find(
        ({ id }) => id === initialProductId,
      );
      return (
        <div role="dialog">
          <span data-testid="won-dialog-model">
            {selectedProduct
              ? `${selectedProduct.brand} ${selectedProduct.model} ${selectedProduct.version ?? ''}`.trim()
              : 'Nenhum'}
          </span>
        </div>
      );
    },
  };
});

Element.prototype.scrollIntoView = vi.fn();

type ContactRecordProps = Parameters<typeof ContactRecord>[0];
type ActivityType = Database['public']['Enums']['activity_type'];
type ActivityRow = ContactRecordProps['activities'][number];

const stages: ContactRecordProps['stages'] = [
  {
    id: 'stage-new',
    name: 'Novo lead',
    phase: 'presales',
    position: 1,
    system_kind: 'new_lead',
    active: true,
  },
  {
    id: 'stage-negotiation',
    name: 'Em negociação',
    phase: 'sales',
    position: 1,
    system_kind: 'negotiating',
    active: true,
  },
  {
    id: 'stage-won',
    name: 'Ganho',
    phase: 'sales',
    position: 9,
    system_kind: 'won',
    active: true,
  },
  {
    id: 'stage-lost',
    name: 'Perdido',
    phase: 'sales',
    position: 10,
    system_kind: 'lost',
    active: true,
  },
];

const contact = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Mariana Costa',
  phone_e164: '+5511994621347',
  city: 'Goiânia',
  anonymized_at: null,
  created_at: '2026-12-10T13:00:00.000Z',
  stage_id: 'stage-negotiation',
  stage_entered_at: '2026-12-12T13:00:00.000Z',
  assignee_kind: 'user',
  assignee_user_id: 'seller-1',
  source_type: 'nets',
  source_detail_id: 'source-1',
  model_interest_id: 'product-1',
  opt_out: false,
  automations_paused: false,
  status: 'lead',
  notes: 'Uso urbano',
  handoff_at: null,
  lost_reason_id: null,
  lost_comment: null,
  lost_at: null,
  lost_variant_id: null,
  lost_expected_price: null,
  lost_where: null,
  lost_back_in_stock_alert: false,
  recovery_date: null,
} as unknown as ContactRecordProps['contact'];

const openingHours: OpeningHours = [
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
  currentUserId: 'seller-1',
  holidays: [],
  hours: openingHours,
  m5At: '08:00',
  m5Enabled: true,
  profiles: [{ id: 'seller-1', fullName: 'Eduardo Ferreira' }],
  products: [
    { id: 'product-1', brand: 'Zenthor', model: 'ZTX', version: 'Pro' },
  ],
};

const baseProps = {
  activityLookups: {
    profiles: { 'seller-1': 'Eduardo Ferreira' },
    stages: { 'stage-new': 'Novo lead', 'stage-negotiation': 'Em negociação' },
    paymentMethods: {
      credit_card: 'Cartão de crédito',
      pix: 'Pix',
      cash: 'Dinheiro',
      down_payment_card: 'Entrada + cartão',
    },
    lostReasons: {
      'reason-price': { label: 'Preço', systemKind: 'price' },
    },
  },
  stages,
  products: [
    {
      id: 'product-1',
      brand: 'Zenthor',
      model: 'ZTX',
      version: 'Pro',
      price: 18990,
      variants: [{ id: 'variant-1', color: 'Preto', quantity: 2 }],
    },
  ],
  formProducts: [
    {
      id: 'product-1',
      brand: 'Zenthor',
      model: 'ZTX',
      version: 'Pro',
    },
  ],
  lostReasons: [
    {
      id: 'reason-price',
      label: 'Preço',
      system_kind: 'price',
      recovery_delay_days: 30,
      position: 1,
    },
  ],
  currentLostReason: null,
  currentLostVariant: null,
  profiles: [{ id: 'seller-1', full_name: 'Eduardo Ferreira' }],
  sourceDetails: [
    { id: 'source-1', source_type: 'nets', label: 'Anúncio no Instagram' },
  ],
  currentTags: [],
  availableTags: [],
  sales: [],
  salesConversationId: 'conversation-1',
  visitDialogData,
  nextVisit: null,
  contactTasks: { open: [], done: [] } satisfies ContactTaskSummary,
  canReassign: true,
  canClaim: false,
  canAnonymize: false,
  canDelete: false,
  updateAction: vi.fn().mockResolvedValue({ ok: true }),
  loadError: false,
  showTagsNotice: false,
} satisfies Omit<ContactRecordProps, 'contact' | 'activities'>;

function renderRecord(props: Partial<ContactRecordProps> = {}) {
  return render(
    <ContactRecord
      {...baseProps}
      {...props}
      contact={props.contact ?? contact}
      activities={props.activities ?? []}
    />,
  );
}

function makeActivity(
  type: ActivityType,
  payload: Record<string, unknown>,
  id: number,
): ActivityRow {
  return {
    id,
    type,
    payload: payload as ActivityRow['payload'],
    actor_kind: 'system',
    actor_id: null,
    created_at: '2026-12-13T12:00:00.000Z',
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  refresh.mockReset();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('ContactRecord header actions', () => {
  it('shows both outcome actions and the sales conversation for an open contact', () => {
    renderRecord();

    expect(
      screen.getByRole('button', { name: 'Marcar como perdido' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Marcar como ganho' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('link', { name: 'Abrir conversa' }).getAttribute('href'),
    ).toBe('/conversas?c=conversation-1');
  });

  it('keeps a single stage control in the stepper without a visits and tasks placeholder', () => {
    renderRecord();

    expect(screen.queryByText('Visitas e tarefas chegam em breve.')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Mover para Novo lead' }),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Mover para Em negociação' }),
    ).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Etapa' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar etapa' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Tarefas' })).not.toBeNull();
    expect(screen.getByText('Nenhuma tarefa aberta.')).not.toBeNull();
  });

  it('moves the contact to another stage from the stepper', async () => {
    const user = userEvent.setup();
    updateStage.mockResolvedValue({ ok: true });
    renderRecord();

    await user.click(
      screen.getByRole('button', { name: 'Mover para Novo lead' }),
    );

    await waitFor(() => expect(updateStage).toHaveBeenCalledTimes(1));
    const [contactId, previousState, formData] = updateStage.mock.calls[0] as [
      string,
      unknown,
      FormData,
    ];
    expect(contactId).toBe(contact.id);
    expect(previousState).toBeNull();
    expect(formData.get('stage_id')).toBe('stage-new');
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('takes the contact out of the funnel from the more actions menu', async () => {
    const user = userEvent.setup();
    updateStage.mockResolvedValue({ ok: true });
    renderRecord();

    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    await user.click(screen.getByRole('menuitem', { name: 'Tirar do funil' }));

    await waitFor(() => expect(updateStage).toHaveBeenCalledTimes(1));
    const formData = updateStage.mock.calls[0]?.[2] as FormData;
    expect(formData.get('stage_id')).toBe('none');
  });

  it('asks before moving a lost contact, since that clears the loss details', async () => {
    const user = userEvent.setup();
    updateStage.mockResolvedValue({ ok: true });
    renderRecord({
      contact: {
        ...contact,
        stage_id: 'stage-lost',
        lost_reason_id: 'reason-price',
      },
      activities: [
        makeActivity(
          'stage_changed',
          { from_stage_id: 'stage-negotiation', to_stage_id: 'stage-lost' },
          1,
        ),
      ],
    });

    await user.click(
      screen.getByRole('button', { name: 'Mover para Novo lead' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Mover contato perdido?',
    });
    expect(updateStage).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(updateStage).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: 'Mover para Novo lead' }),
    );
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Mover contato perdido?' }),
      ).getByRole('button', { name: 'Mover para Novo lead' }),
    );

    await waitFor(() => expect(updateStage).toHaveBeenCalledTimes(1));
    const formData = updateStage.mock.calls[0]?.[2] as FormData;
    expect(formData.get('stage_id')).toBe('stage-new');
  });

  it('shows the paused-automations switch and badge in Dados', () => {
    renderRecord({
      contact: { ...contact, automations_paused: true },
    });

    expect(
      screen.getByRole('switch', { name: 'Pausar mensagens automáticas' }),
    ).not.toBeNull();
    expect(screen.getByText('Automações pausadas')).not.toBeNull();
  });

  it('formats the phone and uses design tags and default-size header actions', () => {
    renderRecord();

    expect(screen.getByText(/\(11\) 99462-1347 · Goiânia/)).not.toBeNull();
    expect(screen.getByText('(11) 99462-1347')).not.toBeNull();

    const heading = screen.getByRole('heading', { name: 'Mariana Costa' });
    const header = heading.closest('[data-slot="card"]');
    const tagLabels = Array.from(
      header?.querySelectorAll('[data-slot="tag"]') ?? [],
    ).map((tag) => tag.textContent);
    expect(tagLabels).toEqual(['Em negociação', 'ZTX', 'Anúncio no Instagram']);

    for (const action of [
      screen.getByRole('link', { name: 'Abrir conversa' }),
      screen.getByRole('button', { name: 'Marcar como perdido' }),
      screen.getByRole('button', { name: 'Marcar como ganho' }),
    ]) {
      expect(action.className).toContain('h-10');
      expect(action.className).toContain('px-4');
    }
  });

  it('keeps only the gain action for a lost contact', () => {
    renderRecord({
      contact: {
        ...contact,
        stage_id: 'stage-lost',
        lost_reason_id: 'reason-price',
      },
      currentLostReason: {
        label: 'Preço',
        system_kind: 'price',
      },
      activities: [
        makeActivity(
          'stage_changed',
          { from_stage_id: 'stage-negotiation', to_stage_id: 'stage-lost' },
          1,
        ),
      ],
    });

    expect(
      screen.queryByRole('button', { name: 'Marcar como perdido' }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Marcar como ganho' }),
    ).not.toBeNull();
    expect(screen.getByText('Perdido · Preço')).not.toBeNull();
  });

  it('hides both outcome actions and shows the won date for a won contact', () => {
    renderRecord({
      contact: {
        ...contact,
        stage_id: 'stage-won',
      },
      sales: [
        {
          id: 'sale-1',
          product_id: 'product-1',
          variant_id: 'variant-1',
          value: 18990,
          payment_method: 'pix',
          down_payment: null,
          installments: null,
          delivery_type: null,
          delivery_date: null,
          note: null,
          sold_at: '2026-12-12T12:00:00.000Z',
          reverted_at: null,
          productLabel: 'Zenthor ZTX Pro',
          variantColor: 'Preto',
        },
      ],
    });

    expect(
      screen.queryByRole('button', { name: 'Marcar como perdido' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Marcar como ganho' }),
    ).toBeNull();
    const wonTag = screen.getByText('Ganho em 12/12/2026');
    expect(wonTag.getAttribute('data-slot')).toBe('tag');
    expect(screen.queryByRole('combobox', { name: 'Etapa' })).toBeNull();
    expect(
      screen.queryAllByRole('button', { name: /^Mover para / }),
    ).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });

  it('uses the renamed method label in sale details and activity history', () => {
    const paymentLabel = 'Pagamento instantâneo';
    renderRecord({
      activityLookups: {
        ...baseProps.activityLookups,
        paymentMethods: { pix: paymentLabel },
      },
      contact: {
        ...contact,
        stage_id: 'stage-won',
      },
      activities: [
        makeActivity(
          'won',
          {
            product_label: 'Zenthor ZTX Pro',
            variant_color: 'Preto',
            value: 18990,
            payment_method: 'pix',
          },
          1,
        ),
      ],
      sales: [
        {
          id: 'sale-1',
          product_id: 'product-1',
          variant_id: 'variant-1',
          value: 18990,
          payment_method: 'pix',
          down_payment: null,
          installments: null,
          delivery_type: null,
          delivery_date: null,
          note: null,
          sold_at: '2026-12-12T12:00:00.000Z',
          reverted_at: null,
          productLabel: 'Zenthor ZTX Pro',
          variantColor: 'Preto',
        },
      ],
    });

    expect(screen.getByText(paymentLabel)).not.toBeNull();
    expect(
      screen.getByRole('list', { name: 'Histórico' }).textContent,
    ).toContain(paymentLabel);
  });

  it('shows an unknown payment method key on a historical sale', () => {
    renderRecord({
      contact: {
        ...contact,
        stage_id: 'stage-won',
      },
      sales: [
        {
          id: 'sale-1',
          product_id: 'product-1',
          variant_id: 'variant-1',
          value: 18990,
          payment_method: 'legacy_method',
          down_payment: null,
          installments: null,
          delivery_type: null,
          delivery_date: null,
          note: null,
          sold_at: '2026-12-12T12:00:00.000Z',
          reverted_at: null,
          productLabel: 'Zenthor ZTX Pro',
          variantColor: 'Preto',
        },
      ],
    });

    expect(screen.getByText('legacy_method')).not.toBeNull();
  });

  it('uses the refreshed model when opening the Won dialog', async () => {
    const products = [
      ...baseProps.products,
      {
        id: 'product-2',
        brand: 'Zenthor',
        model: 'ZTX',
        version: 'Sport',
        price: 20990,
        variants: [{ id: 'variant-2', color: 'Azul', quantity: 1 }],
      },
    ];
    const formProducts = [
      ...baseProps.formProducts,
      {
        id: 'product-2',
        brand: 'Zenthor',
        model: 'ZTX',
        version: 'Sport',
      },
    ];
    const { rerender } = renderRecord({ formProducts, products });
    rerender(
      <ContactRecord
        {...baseProps}
        contact={{ ...contact, model_interest_id: 'product-2' }}
        activities={[]}
        formProducts={formProducts}
        products={products}
      />,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Marcar como ganho' }));

    expect(screen.getByTestId('won-dialog-model').textContent).toBe(
      'Zenthor ZTX Sport',
    );
  });

  it('opens visit scheduling from the Próxima visita card', async () => {
    const user = userEvent.setup();
    renderRecord();

    expect(screen.getByText('Nenhuma visita agendada.')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Agendar visita' }));

    expect(
      screen.getByRole('heading', { name: 'Agendar visita' }),
    ).not.toBeNull();
    expect(
      within(screen.getByRole('dialog')).getByText(
        'Mariana Costa · (11) 99462-1347',
      ),
    ).not.toBeNull();
  });

  it('hides visit scheduling for an unassigned contact without claim access', () => {
    renderRecord({
      canClaim: false,
      canReassign: false,
      contact: {
        ...contact,
        assignee_kind: 'none',
        assignee_user_id: null,
      },
    });

    expect(screen.queryByRole('button', { name: 'Agendar visita' })).toBeNull();
  });

  it('allows scheduling an unassigned AI contact without offering to claim it', () => {
    renderRecord({
      canClaim: false,
      canReassign: false,
      canScheduleUnassigned: true,
      contact: {
        ...contact,
        assignee_kind: 'ai',
        assignee_user_id: null,
      },
    });

    expect(
      screen.getByRole('button', { name: 'Agendar visita' }),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Assumir contato' }),
    ).toBeNull();
  });

  it('opens visit details from Registrar visita', async () => {
    const nextVisit = {
      id: 'visit-1',
      contact_id: contact.id,
      seller_id: 'seller-1',
      product_id: 'product-1',
      starts_at: '2026-12-16T13:00:00.000Z',
      duration_min: 60,
      status: 'scheduled',
      confirmed_at: null,
      notes: 'Test ride',
      cancel_reason: null,
      contact: {
        id: contact.id,
        name: 'Mariana Costa',
        phone: '+5511994621347',
        modelInterestId: 'product-1',
        assigneeUserId: 'seller-1',
        conversationId: 'conversation-1',
      },
      productModel: 'ZTX Pro',
      sellerName: 'Eduardo Ferreira',
      scheduledMessages: [],
    } as unknown as AgendaVisit;
    const user = userEvent.setup();
    renderRecord({
      nextVisit: {
        ...nextVisit,
        scheduledMessages: [
          {
            id: 'message-1',
            code: 'M5',
            scheduled_for: '2026-12-15T12:30:00.000Z',
            status: 'scheduled',
            skip_reason: null,
          },
        ],
      },
      visitDialogData: { ...visitDialogData, m5At: '09:30' },
    });

    expect(screen.getByText('Confirmação às 9h30 do dia')).not.toBeNull();
    expect(screen.getByText('Agendada')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Registrar visita' }));

    expect(
      screen.getByRole('heading', { name: 'Detalhes da visita' }),
    ).not.toBeNull();
  });
});

describe('ContactRecord anonymization', () => {
  it('shows the LGPD action only when the user can anonymize contacts', async () => {
    const user = userEvent.setup();
    renderRecord();
    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(
      screen.queryByRole('menuitem', {
        name: 'Anonimizar contato (LGPD)',
      }),
    ).toBeNull();

    cleanup();
    renderRecord({ canAnonymize: true });
    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(
      screen.getByRole('menuitem', {
        name: 'Anonimizar contato (LGPD)',
      }),
    ).not.toBeNull();
  });

  it('requires the typed phrase before enabling the irreversible action', async () => {
    const user = userEvent.setup();
    anonymizeContact.mockResolvedValue({ ok: true });
    renderRecord({ canAnonymize: true });

    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    await user.click(
      screen.getByRole('menuitem', {
        name: 'Anonimizar contato (LGPD)',
      }),
    );
    const confirm = screen.getByRole('button', {
      name: 'Anonimizar',
    }) as HTMLButtonElement;
    const input = screen.getByRole('textbox', {
      name: 'Digite ANONIMIZAR para confirmar',
    });
    expect(confirm.disabled).toBe(true);
    expect(screen.getByText('Esta ação não pode ser desfeita.')).not.toBeNull();

    await user.type(input, '  anonimizar  ');
    expect(confirm.disabled).toBe(false);
    await user.click(confirm);
    await waitFor(() =>
      expect(anonymizeContact).toHaveBeenCalledWith(
        contact.id,
        '  anonimizar  ',
      ),
    );
  });

  it('renders anonymized contacts without personal controls', () => {
    renderRecord({
      canAnonymize: true,
      contact: {
        ...contact,
        anonymized_at: '2026-12-18T12:00:00.000Z',
      },
    });

    expect(
      screen.getByRole('heading', { name: 'Contato anonimizado' }),
    ).not.toBeNull();
    expect(
      screen.getByText(/Anonimizado em 18\/12\/2026 \(LGPD\)/),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Marcar como ganho' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Marcar como perdido' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar contato' })).toBeNull();
    expect(
      screen.queryByRole('switch', { name: 'Pausar mensagens automáticas' }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: 'Abrir conversa' })).toBeNull();
    expect(
      screen.getAllByText('Não há dados pessoais disponíveis neste cartão.'),
    ).toHaveLength(5);
  });
});

describe('ContactRecord permanent deletion', () => {
  it('shows the delete action only when the user has permission', async () => {
    const user = userEvent.setup();
    renderRecord();

    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(
      screen.queryByRole('menuitem', { name: 'Apagar contato' }),
    ).toBeNull();

    cleanup();
    renderRecord({ canDelete: true });
    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(
      screen.getByRole('menuitem', { name: 'Apagar contato' }),
    ).not.toBeNull();
  });
});

describe('ContactStageStepper', () => {
  it('renders completed, current, upcoming and lost states', () => {
    const { container } = render(
      <ContactStageStepper
        handoffAt={null}
        isLost
        lostReasonLabel="Preço"
        selectedStageId="stage-negotiation"
        stages={stages}
      />,
    );

    expect(container.querySelector('[data-step-state="done"]')).not.toBeNull();
    expect(
      container.querySelector('[data-step-state="current"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-step-state="upcoming"]'),
    ).not.toBeNull();
    expect(screen.getByText('Perdido · Preço')).not.toBeNull();
    const stageLabel = screen.getByText('Novo lead');
    expect(stageLabel.className).toContain('text-size-label');
    expect(stageLabel.className).toContain('font-medium');
  });
});

describe('ContactRecord history', () => {
  it('shows task titles with their actor in created and done activity details', () => {
    const taskActivity = (type: 'task_created' | 'task_done', id: number) => ({
      ...makeActivity(type, { title: 'Separar ZTX Pro para a cliente' }, id),
      actor_kind: 'user' as const,
      actor_id: 'seller-1',
    });
    renderRecord({
      activities: [
        taskActivity('task_created', 7),
        taskActivity('task_done', 8),
      ],
    });

    expect(
      screen.getAllByText(
        'Separar ZTX Pro para a cliente · por Eduardo Ferreira',
      ),
    ).toHaveLength(2);
  });

  it('filters stage and conversation-state events and shows the task empty state', async () => {
    renderRecord({
      activities: [
        makeActivity(
          'stage_changed',
          {
            from_stage_id: 'stage-new',
            to_stage_id: 'stage-negotiation',
          },
          2,
        ),
        makeActivity('inbox_changed', { from: 'other', to: 'sales' }, 3),
        makeActivity('note', { text: 'Retornar amanhã.' }, 4),
      ],
    });
    const user = userEvent.setup();

    expect(
      screen.getByText('Etapa alterada: Novo lead → Em negociação'),
    ).not.toBeNull();
    expect(screen.getByText('Caixa de entrada alterada')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Etapas' }));
    expect(
      screen.getByText('Etapa alterada: Novo lead → Em negociação'),
    ).not.toBeNull();
    expect(screen.queryByText('Caixa de entrada alterada')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Mensagens' }));
    expect(screen.getByText('Caixa de entrada alterada')).not.toBeNull();
    expect(
      screen.queryByText('Etapa alterada: Novo lead → Em negociação'),
    ).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Tarefas' }));
    expect(screen.getByText('Nenhuma tarefa ainda.')).not.toBeNull();
  });

  it('uses current lost fields only for the latest loss activity', () => {
    renderRecord({
      contact: {
        ...contact,
        stage_id: 'stage-lost',
        lost_reason_id: 'reason-price',
        lost_comment: 'Comentário atual',
        lost_expected_price: 17000,
      },
      currentLostReason: {
        label: 'Preço',
        system_kind: 'price',
      },
      activities: [
        makeActivity('lost', { reason_id: 'reason-price' }, 5),
        makeActivity('lost', { reason_id: 'reason-price' }, 6),
      ],
    });

    const timeline = screen.getByRole('list', { name: 'Histórico' });
    expect(within(timeline).getAllByText(/Comentário atual/)).toHaveLength(1);
    expect(within(timeline).getAllByText(/esperava R\$/)).toHaveLength(1);
  });

  it('opens the edit sheet with the existing contact form', async () => {
    renderRecord();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Editar contato' }));

    const sheet = screen.getByRole('dialog');
    expect(
      within(sheet).getByRole('heading', { name: 'Editar contato' }),
    ).not.toBeNull();
    expect(
      within(sheet).getByRole('textbox', { name: 'Telefone' }),
    ).not.toBeNull();
  });

  it('toasts validation errors when saving contact edits', async () => {
    vi.clearAllMocks();
    const updateAction = vi.fn().mockResolvedValue({
      error: 'Informe um telefone válido.',
      fieldErrors: { phone: ['Informe um telefone válido.'] },
    });
    renderRecord({ updateAction });
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Editar contato' }));

    const sheet = screen.getByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: /salvar/i }));

    await waitFor(() => {
      expect(updateAction).toHaveBeenCalledOnce();
      expect(notifyError).toHaveBeenCalledWith('Informe um telefone válido.');
    });
    expect(notifyError).toHaveBeenCalledOnce();
    expect(
      within(sheet).getByText('Informe um telefone válido.'),
    ).not.toBeNull();
    expect(notifySuccess).not.toHaveBeenCalled();
  });

  it('shows the assigned seller as read-only without a reassignment control', () => {
    renderRecord({ canReassign: false, canClaim: false });

    expect(screen.queryByRole('combobox', { name: 'Responsável' })).toBeNull();
    expect(screen.getByText('Eduardo Ferreira')).not.toBeNull();
  });
});

describe('ContactRecord qualification slots', () => {
  function cardRows(title: string) {
    const card = screen
      .getByRole('heading', { name: title })
      .closest('[data-slot="card"]');
    if (!(card instanceof HTMLElement)) throw new Error(`No ${title} card`);

    return Array.from(card.querySelectorAll('span.text-texto2')).map(
      (label) => [label.textContent, label.nextElementSibling?.textContent],
    );
  }

  it('shows the AI-collected slots in Dados and Interesse with pt-BR labels', () => {
    renderRecord({
      contact: {
        ...contact,
        in_goiania: true,
        purchase_type: 'own_use',
        payment_interest: ['credit_card', 'pix'],
        color_interest: 'Preta',
        usage: 'work',
        daily_distance_km: 15,
      },
    });

    expect(cardRows('Dados')).toContainEqual(['Em Goiânia', 'Sim']);
    expect(cardRows('Interesse')).toEqual([
      ['Modelo', expect.any(String)],
      ['Cor', 'Preta'],
      ['Uso', 'Trabalho'],
      ['Distância', '15 km por dia'],
      ['Pagamento', 'Cartão de crédito, Pix'],
      ['Tipo de compra', 'Uso próprio'],
    ]);
  });

  it('shows a known "not in Goiânia" answer', () => {
    renderRecord({ contact: { ...contact, in_goiania: false } });

    expect(cardRows('Dados')).toContainEqual(['Em Goiânia', 'Não']);
  });

  it('hides empty and unknown slot values', () => {
    renderRecord({
      contact: {
        ...contact,
        in_goiania: null,
        purchase_type: null,
        payment_interest: [],
        color_interest: '  ',
        usage: null,
        daily_distance_km: null,
      },
    });

    expect(cardRows('Dados').some(([label]) => label === 'Em Goiânia')).toBe(
      false,
    );
    expect(cardRows('Interesse')).toEqual([['Modelo', expect.any(String)]]);
  });

  it('keeps the cards unchanged when the loader omits the slots', () => {
    renderRecord();

    expect(cardRows('Interesse')).toEqual([['Modelo', expect.any(String)]]);
  });

  it('shows the AI handoff reason in Dados', () => {
    renderRecord({ contact: { ...contact, handoff_reason: 'human_request' } });

    expect(cardRows('Dados')).toContainEqual([
      'Motivo da passagem',
      'Cliente pediu uma pessoa',
    ]);
    expect(document.querySelector('[data-slot="handoff-question"]')).toBeNull();
  });

  it.each([
    ['wrong_number', 'Número errado'],
    ['spam', 'Spam'],
    ['no_interest', 'Sem interesse'],
    ['just_curious', 'Só curiosidade'],
  ])('shows the disqualifying handoff reason %s', (reason, label) => {
    renderRecord({ contact: { ...contact, handoff_reason: reason } });

    expect(cardRows('Dados')).toContainEqual(['Motivo da passagem', label]);
  });

  it('shows the unanswered question when the AI could not answer', () => {
    renderRecord({
      contact: {
        ...contact,
        handoff_reason: 'cannot_answer',
        handoff_question: 'A bateria aguenta chuva forte?',
      },
    });

    expect(cardRows('Dados')).toContainEqual([
      'Motivo da passagem',
      'Não soube responder',
    ]);
    const question = document.querySelector('[data-slot="handoff-question"]');
    expect(question?.textContent).toContain(
      'Pergunta que a IA não soube responder',
    );
    expect(question?.textContent).toContain('A bateria aguenta chuva forte?');
  });

  it('hides the handoff rows without a known reason', () => {
    renderRecord({
      contact: { ...contact, handoff_reason: 'unknown', handoff_question: 'x' },
    });

    expect(
      cardRows('Dados').some(([label]) => label === 'Motivo da passagem'),
    ).toBe(false);
    expect(document.querySelector('[data-slot="handoff-question"]')).toBeNull();
  });

  it('shows a zero daily distance', () => {
    renderRecord({ contact: { ...contact, daily_distance_km: 0 } });

    expect(cardRows('Interesse')).toContainEqual(['Distância', '0 km por dia']);
  });
});
