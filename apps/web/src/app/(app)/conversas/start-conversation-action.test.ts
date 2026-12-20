import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { startConversationAction } from './start-conversation-action';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

const conversationId = 'c9120000-0000-4000-8000-000000000001';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: conversationId, error: null });
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
});

describe('startConversationAction', () => {
  it('normalizes the phone, calls the user RPC, and revalidates conversations', async () => {
    await expect(
      startConversationAction({
        phone: '(62) 99999-0000',
        name: 'Ana',
      }),
    ).resolves.toEqual({ ok: true, conversationId });

    expect(createClient).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith('start_conversation', {
      p_phone: '+5562999990000',
      p_name: 'Ana',
    });
    expect(revalidatePath).toHaveBeenCalledWith('/conversas');
  });

  it('starts a conversation using a visible contact id', async () => {
    const contactId = 'c9100000-0000-4000-8000-000000000101';

    await expect(startConversationAction({ contactId })).resolves.toEqual({
      ok: true,
      conversationId,
    });

    expect(mocks.rpc).toHaveBeenCalledWith('start_conversation', {
      p_contact_id: contactId,
    });
  });

  it('returns invalid_phone without calling the RPC when normalization fails', async () => {
    await expect(
      startConversationAction({ phone: 'not a phone' }),
    ).resolves.toEqual({ ok: false, error: 'invalid_phone' });

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects malformed inputs without calling the RPC', async () => {
    await expect(
      startConversationAction({ contactId: 'invalid' }),
    ).resolves.toEqual({ ok: false, error: 'failed' });
    await expect(startConversationAction(null)).resolves.toEqual({
      ok: false,
      error: 'failed',
    });
    await expect(
      startConversationAction({
        contactId: 'c9100000-0000-4000-8000-000000000101',
        phone: '62999990000',
      }),
    ).resolves.toEqual({ ok: false, error: 'failed' });

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects names longer than 120 characters', async () => {
    await expect(
      startConversationAction({
        phone: '62999990000',
        name: 'a'.repeat(121),
      }),
    ).resolves.toEqual({ ok: false, error: 'failed' });

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid_phone', 'invalid_phone'],
    ['contact_not_visible', 'contact_not_visible'],
    ['contact_anonymized', 'contact_anonymized'],
    ['contact_without_phone', 'contact_without_phone'],
    ['no_channel', 'no_channel'],
  ] as const)('maps the RPC error %s', async (message, error) => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message },
    });

    await expect(
      startConversationAction({
        contactId: 'c9100000-0000-4000-8000-000000000101',
      }),
    ).resolves.toEqual({ ok: false, error });
  });

  it('maps unexpected RPC failures to failed', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: 'unexpected' },
    });

    await expect(
      startConversationAction({
        contactId: 'c9100000-0000-4000-8000-000000000101',
      }),
    ).resolves.toEqual({ ok: false, error: 'failed' });
  });
});
