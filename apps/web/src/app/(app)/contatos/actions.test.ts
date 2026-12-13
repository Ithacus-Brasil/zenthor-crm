import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  updateContactAutomationsPausedAction,
  updateContactStageAction,
} from './actions';

const { contactQuery, createClient, from, revalidatePath, rpc } = vi.hoisted(
  () => {
    const contactQuery = {
      eq: vi.fn(),
      maybeSingle: vi.fn(),
      select: vi.fn(),
      update: vi.fn(),
    };
    contactQuery.eq.mockReturnValue(contactQuery);
    contactQuery.select.mockReturnValue(contactQuery);
    contactQuery.update.mockReturnValue(contactQuery);

    return {
      contactQuery,
      createClient: vi.fn(),
      from: vi.fn(() => contactQuery),
      revalidatePath: vi.fn(),
      rpc: vi.fn(),
    };
  },
);

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ error: null });
  contactQuery.maybeSingle.mockResolvedValue({
    data: { stage_id: null },
    error: null,
  });
  createClient.mockResolvedValue({ from, rpc });
});

describe('updateContactAutomationsPausedAction', () => {
  it('updates the contact pause state and revalidates its views', async () => {
    const contactId = '11111111-1111-4111-8111-111111111111';
    const result = await updateContactAutomationsPausedAction(contactId, true);

    expect(result).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith('contacts');
    expect(contactQuery.update).toHaveBeenCalledWith({
      automations_paused: true,
    });
    expect(contactQuery.eq).toHaveBeenCalledWith('id', contactId);
    expect(revalidatePath).toHaveBeenCalledWith('/conversas');
    expect(revalidatePath).toHaveBeenCalledWith('/contatos');
    expect(revalidatePath).toHaveBeenCalledWith(`/contatos/${contactId}`);
  });
});

describe('updateContactStageAction', () => {
  const contactId = '11111111-1111-4111-8111-111111111111';
  const stageId = '22222222-2222-4222-8222-222222222222';

  it('uses move_contact_stage for stage updates', async () => {
    const formData = new FormData();
    formData.set('stage_id', stageId);

    const result = await updateContactStageAction(contactId, null, formData);

    expect(result).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('move_contact_stage', {
      p_contact_id: contactId,
      p_stage_id: stageId,
    });
  });

  it('passes null to move_contact_stage for outside-pipeline contacts', async () => {
    contactQuery.maybeSingle.mockResolvedValue({
      data: { stage_id: stageId },
      error: null,
    });
    const formData = new FormData();
    formData.set('stage_id', '');

    const result = await updateContactStageAction(contactId, null, formData);

    expect(result).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('move_contact_stage', {
      p_contact_id: contactId,
      p_stage_id: null,
    });
  });

  it('skips the RPC when the selected stage is unchanged', async () => {
    contactQuery.maybeSingle.mockResolvedValue({
      data: { stage_id: stageId },
      error: null,
    });
    const formData = new FormData();
    formData.set('stage_id', stageId);

    const result = await updateContactStageAction(contactId, null, formData);

    expect(result).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledWith('contacts');
  });

  it.each([
    ['22023', ptBR.contacts.errors.stageTerminal],
    ['42501', ptBR.contacts.errors.stageSaleRevert],
  ])(
    'maps SQLSTATE %s to the stage-specific message',
    async (code, message) => {
      rpc.mockResolvedValue({ error: { code } });
      const formData = new FormData();
      formData.set('stage_id', stageId);

      const result = await updateContactStageAction(contactId, null, formData);

      expect(result).toEqual({ error: message });
      expect(rpc).toHaveBeenCalledWith('move_contact_stage', {
        p_contact_id: contactId,
        p_stage_id: stageId,
      });
    },
  );
});
