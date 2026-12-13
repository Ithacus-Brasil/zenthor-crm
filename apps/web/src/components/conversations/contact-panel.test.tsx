// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactPanel } from './contact-panel';
import type { ConversationListRow } from '@/lib/conversations/query';
import type { ConversationStageOption } from '@/lib/conversations/page-data';

const {
  addContactTag,
  removeContactTag,
  updateAssignee,
  updateModel,
  updateStage,
} = vi.hoisted(() => ({
  addContactTag: vi.fn(),
  removeContactTag: vi.fn(),
  updateAssignee: vi.fn(),
  updateModel: vi.fn(),
  updateStage: vi.fn(),
}));

vi.mock('@/app/(app)/contatos/actions', () => ({
  addContactNoteAction: vi.fn(),
  addContactTagAction: addContactTag,
  removeContactTagAction: removeContactTag,
  updateContactAssigneeAction: updateAssignee,
  updateContactModelInterestAction: updateModel,
  updateContactStageAction: updateStage,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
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
    stage: null,
    assignee: null,
    model: null,
    tags: [{ id: 'tag-1', name: 'Prioridade', color: '#123456' }],
  },
} as unknown as ConversationListRow;

function renderPanel({
  conversation = row,
  currentUserRoleKey = 'manager',
  canReassign = true,
  stages = [
    {
      id: 'stage-1',
      name: 'Contato',
      phase: 'presales',
      position: 1,
      system_kind: 'new_lead',
    },
  ],
}: {
  conversation?: ConversationListRow;
  currentUserRoleKey?: string;
  canReassign?: boolean;
  stages?: ConversationStageOption[];
} = {}) {
  const onContactUpdated = vi.fn();
  render(
    <ContactPanel
      canReassign={canReassign}
      conversation={conversation}
      currentUserRoleKey={currentUserRoleKey}
      onContactUpdated={onContactUpdated}
      products={[
        { id: 'product-1', brand: 'Zenthor', model: 'ZTX', version: 'Pro' },
      ]}
      profiles={[{ id: 'user-1', full_name: 'Ana' }]}
      stages={stages}
      tags={[
        { id: 'tag-1', name: 'Prioridade', color: '#123456' },
        { id: 'tag-2', name: 'Retorno', color: '#654321' },
      ]}
    />,
  );
  return onContactUpdated;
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

  it('lets an unassigned seller claim the contact', async () => {
    updateAssignee.mockResolvedValue({ ok: true });
    const onContactUpdated = renderPanel({
      canReassign: false,
      currentUserRoleKey: 'seller',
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
});
