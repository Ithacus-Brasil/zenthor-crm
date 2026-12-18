import { beforeEach, describe, expect, it, vi } from 'vitest';
import { switchChannelNumberAction } from './actions';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getCurrentUser: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

const channelId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const insert = vi.fn();

describe('switchChannelNumberAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({
      permissions: ['whatsapp.manage'],
    });
    mocks.createClient.mockResolvedValue({
      from: (table: string) =>
        table === 'channels'
          ? {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: channelId },
                    error: null,
                  }),
                }),
              }),
            }
          : { insert },
    });
    insert.mockResolvedValue({ error: null });
  });

  it('inserts logout then connect in separate requests without client timestamps', async () => {
    await switchChannelNumberAction(channelId, new FormData());

    expect(insert).toHaveBeenCalledTimes(2);
    const commands = insert.mock.calls.map(
      ([payload]) =>
        payload as {
          channel_id: string;
          command: string;
          created_at?: string;
        },
    );
    expect(commands.map(({ command }) => command)).toEqual([
      'logout',
      'connect',
    ]);
    expect(commands.every(({ channel_id }) => channel_id === channelId)).toBe(
      true,
    );
    expect(commands.every(({ created_at }) => created_at === undefined)).toBe(
      true,
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/ajustes/whatsapp');
  });
});
