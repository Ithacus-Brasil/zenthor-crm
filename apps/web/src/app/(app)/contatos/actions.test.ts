import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  anonymizeContactAction,
  createContactAction,
  deleteContactAction,
  importContactsAction,
  updateContactAutomationsPausedAction,
  updateContactAction,
  updateContactAssigneeAction,
  updateContactStageAction,
} from './actions';

const {
  contactQuery,
  createClient,
  from,
  getCurrentUser,
  revalidatePath,
  redirect,
  rpc,
} = vi.hoisted(() => {
  const contactQuery = {
    eq: vi.fn(),
    insert: vi.fn(),
    maybeSingle: vi.fn(),
    select: vi.fn(),
    single: vi.fn(),
    update: vi.fn(),
  };
  contactQuery.eq.mockReturnValue(contactQuery);
  contactQuery.insert.mockReturnValue(contactQuery);
  contactQuery.select.mockReturnValue(contactQuery);
  contactQuery.update.mockReturnValue(contactQuery);

  return {
    contactQuery,
    createClient: vi.fn(),
    from: vi.fn(() => contactQuery),
    getCurrentUser: vi.fn(),
    revalidatePath: vi.fn(),
    redirect: vi.fn(),
    rpc: vi.fn(),
  };
});

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser }));
vi.mock('@/lib/supabase/server', () => ({ createClient }));

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ error: null });
  contactQuery.maybeSingle.mockResolvedValue({
    data: { stage_id: null },
    error: null,
  });
  contactQuery.single.mockResolvedValue({
    data: { id: '33333333-3333-4333-8333-333333333333' },
    error: null,
  });
  getCurrentUser.mockResolvedValue({
    permissions: ['contacts.anonymize'],
  });
  createClient.mockResolvedValue({ from, rpc });
});

describe('createContactAction', () => {
  it('redirects to the created contact with a flash notice', async () => {
    const contactId = '33333333-3333-4333-8333-333333333333';
    const formData = new FormData();
    formData.set('name', 'Ana');
    formData.set('phone', '62999999999');

    await createContactAction(null, formData);

    expect(redirect).toHaveBeenCalledWith(
      `/contatos/${contactId}?aviso=criado`,
    );
  });

  it('returns the name-or-phone error and marks both fields', async () => {
    const result = await createContactAction(null, new FormData());

    expect(result).toEqual({
      error: 'Informe o nome ou o telefone.',
      fieldErrors: {
        name: ['Informe o nome ou o telefone.'],
        phone: ['Informe o nome ou o telefone.'],
      },
    });
  });

  it('creates a name-only contact with a null phone', async () => {
    const formData = new FormData();
    formData.set('name', 'Ana');

    await createContactAction(null, formData);

    expect(contactQuery.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ana',
        phone_e164: null,
      }),
    );
  });

  it('preserves the duplicate-phone error path', async () => {
    const formData = new FormData();
    formData.set('name', 'Ana');
    formData.set('phone', '(62) 99999-0000');
    contactQuery.single.mockResolvedValue({
      data: null,
      error: { code: '23505' },
    });

    const result = await createContactAction(null, formData);

    expect(result).toEqual({ error: ptBR.contacts.errors.duplicatePhone });
  });
});

describe('updateContactAction validation', () => {
  it('returns action and field errors for an invalid phone', async () => {
    const formData = new FormData();
    formData.set('phone', 'not a phone');

    const result = await updateContactAction(
      '11111111-1111-4111-8111-111111111111',
      null,
      formData,
    );

    expect(result).toEqual({
      error: ptBR.contacts.validation.invalidPhone,
      fieldErrors: {
        phone: [ptBR.contacts.validation.invalidPhone],
      },
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects clearing a WhatsApp contact phone', async () => {
    const formData = new FormData();
    formData.set('name', 'Ana');
    formData.set('phone', '');
    formData.set(
      'original',
      JSON.stringify({
        name: 'Ana',
        phone_e164: '+5562999990000',
        city: null,
        model_interest_id: null,
        source_type: null,
        source_detail_id: null,
        notes: null,
        opt_out: false,
      }),
    );

    const result = await updateContactAction(
      '11111111-1111-4111-8111-111111111111',
      null,
      formData,
    );

    expect(result).toEqual({
      error: ptBR.contacts.validation.phoneCannotBeRemoved,
      fieldErrors: {
        phone: [ptBR.contacts.validation.phoneCannotBeRemoved],
      },
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('allows editing a name-only contact with an empty phone', async () => {
    const formData = new FormData();
    formData.set('name', 'Ana');
    formData.set('phone', '');
    formData.set('city', 'Goiânia');
    formData.set(
      'original',
      JSON.stringify({
        name: 'Ana',
        phone_e164: null,
        city: null,
        model_interest_id: null,
        source_type: null,
        source_detail_id: null,
        notes: null,
        opt_out: false,
      }),
    );

    const result = await updateContactAction(
      '11111111-1111-4111-8111-111111111111',
      null,
      formData,
    );

    expect(result).toEqual({ ok: true });
    expect(contactQuery.update).toHaveBeenCalledWith({ city: 'Goiânia' });
  });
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

  describe('anonymizeContactAction', () => {
    const contactId = '11111111-1111-4111-8111-111111111111';

    it('requires the confirmation phrase before contacting the server', async () => {
      const result = await anonymizeContactAction(contactId, 'apagar');

      expect(result).toEqual({
        error: ptBR.contacts.anonymize.confirmationError,
      });
      expect(getCurrentUser).not.toHaveBeenCalled();
      expect(createClient).not.toHaveBeenCalled();
    });

    it('validates the contact id as a UUID', async () => {
      const result = await anonymizeContactAction('invalid-id', 'ANONIMIZAR');

      expect(result).toEqual({
        error: ptBR.contacts.anonymize.confirmationError,
      });
      expect(getCurrentUser).not.toHaveBeenCalled();
    });

    it('checks permission, calls the RPC, and revalidates affected pages', async () => {
      const result = await anonymizeContactAction(contactId, '  anonimizar  ');

      expect(result).toEqual({ ok: true });
      expect(rpc).toHaveBeenCalledWith('anonymize_contact', {
        p_contact_id: contactId,
      });
      expect(revalidatePath.mock.calls).toEqual([
        ['/contatos'],
        [`/contatos/${contactId}`],
        ['/conversas'],
        ['/pipeline'],
      ]);
    });

    it('rejects callers without the anonymization permission', async () => {
      getCurrentUser.mockResolvedValue({ permissions: [] });

      const result = await anonymizeContactAction(contactId, 'ANONIMIZAR');

      expect(result).toEqual({ error: ptBR.contacts.errors.permission });
      expect(rpc).not.toHaveBeenCalled();
    });

    it('returns an RPC error without revalidating pages', async () => {
      rpc.mockResolvedValue({ error: { code: '42501' } });

      const result = await anonymizeContactAction(contactId, 'ANONIMIZAR');

      expect(result).toEqual({ error: ptBR.contacts.errors.permission });
      expect(revalidatePath).not.toHaveBeenCalled();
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

describe('updateContactAssigneeAction', () => {
  it('rejects claims when the user lacks contacts.claim and contacts.reassign', async () => {
    getCurrentUser.mockResolvedValueOnce({
      id: '44444444-4444-4444-8444-444444444444',
      permissions: [],
    });
    const formData = new FormData();
    formData.set('assignee_id', 'none');

    await expect(
      updateContactAssigneeAction(
        '33333333-3333-4333-8333-333333333333',
        null,
        formData,
      ),
    ).resolves.toEqual({
      error: ptBR.contacts.errors.claimPermission,
    });
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe('deleteContactAction', () => {
  const contactId = '11111111-1111-4111-8111-111111111111';

  it('requires the APAGAR confirmation before contacting the server', async () => {
    const result = await deleteContactAction(contactId, 'ANONIMIZAR');

    expect(result).toEqual({
      error: ptBR.contacts.delete.confirmationError,
    });
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });

  it('rejects callers without the delete permission', async () => {
    getCurrentUser.mockResolvedValue({ permissions: [] });

    const result = await deleteContactAction(contactId, 'APAGAR');

    expect(result).toEqual({ error: ptBR.contacts.errors.permission });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('calls the RPC and revalidates affected pages on success', async () => {
    getCurrentUser.mockResolvedValue({
      permissions: ['contacts.delete'],
    });

    const result = await deleteContactAction(contactId, ' apagar ');

    expect(result).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('delete_contact', {
      p_contact_id: contactId,
    });
    expect(revalidatePath.mock.calls).toEqual([
      ['/contatos'],
      ['/conversas'],
      ['/pipeline'],
      ['/agenda'],
      ['/tarefas'],
    ]);
  });
});

describe('importContactsAction', () => {
  const validRow = {
    row: 2,
    phone: '+5511990000000',
    tags: [],
  };

  it('checks the contacts.import permission before calling the RPC', async () => {
    getCurrentUser.mockResolvedValue({ permissions: [] });

    const result = await importContactsAction([validRow]);

    expect(result).toEqual({
      created: 0,
      updated: 0,
      errors: [],
      error: ptBR.contacts.errors.permission,
    });
    expect(createClient).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('validates rows before contacting Supabase', async () => {
    getCurrentUser.mockResolvedValue({
      permissions: ['contacts.import'],
    });

    const result = await importContactsAction([
      { ...validRow, phone: 'not-e164' },
    ]);

    expect(result).toEqual({
      created: 0,
      updated: 0,
      errors: [],
      error: ptBR.contacts.import.invalidData,
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it('imports sequential chunks and aggregates their results', async () => {
    getCurrentUser.mockResolvedValue({
      permissions: ['contacts.import'],
    });
    let resolveFirstBatch!: (value: {
      data: { created: number; updated: number; errors: never[] };
      error: null;
    }) => void;
    const firstBatch = new Promise<{
      data: { created: number; updated: number; errors: never[] };
      error: null;
    }>((resolve) => {
      resolveFirstBatch = resolve;
    });
    rpc.mockReturnValueOnce(firstBatch).mockResolvedValueOnce({
      data: {
        created: 0,
        updated: 1,
        errors: [
          { row: 501, field: 'stage', message: 'Etapa não encontrada.' },
        ],
      },
      error: null,
    });
    const rows = Array.from({ length: 501 }, (_, index) => ({
      ...validRow,
      row: index + 2,
    }));

    const importPromise = importContactsAction(rows);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    resolveFirstBatch({
      data: { created: 500, updated: 0, errors: [] },
      error: null,
    });
    const result = await importPromise;

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0]?.[0]).toBe('import_contacts');
    expect(rpc.mock.calls[0]?.[1]?.p_rows).toHaveLength(500);
    expect(rpc.mock.calls[1]?.[0]).toBe('import_contacts');
    expect(rpc.mock.calls[1]?.[1]?.p_rows).toHaveLength(1);
    expect(result).toEqual({
      created: 500,
      updated: 1,
      errors: [{ row: 501, field: 'stage', message: 'Etapa não encontrada.' }],
    });
    expect(revalidatePath.mock.calls).toEqual([['/contatos'], ['/pipeline']]);
  });
});
