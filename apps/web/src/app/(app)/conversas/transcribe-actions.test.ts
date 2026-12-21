import { ScriptedLlmProvider } from '@zenthor/ai';
import type { CurrentUser } from '@/lib/auth/current-user';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { createTestChatProvider } from '@/lib/ai/test-chat-provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { transcribeAudioAction } from './transcribe-actions';

const mocks = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureMessage: mocks.captureMessage }));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/ai/test-chat-provider', () => ({
  createTestChatProvider: vi.fn(),
}));

const user: CurrentUser = {
  id: '00000000-0000-4000-8000-000000000001',
  fullName: 'Ana',
  email: 'ana@example.test',
  roleKey: 'seller',
  roleName: 'Vendedora',
  permissions: [],
};
const messageId = '00000000-0000-4000-8000-000000000002';

const message = {
  id: messageId,
  conversation_id: '00000000-0000-4000-8000-000000000003',
  direction: 'in' as const,
  type: 'audio' as const,
  media_status: 'ready' as 'ready' | 'pending',
  transcript: null as string | null,
  media_path: 'conversation/audio.ogg',
  media_mime: 'audio/ogg',
  media_file_name: 'audio.ogg',
  media_duration_s: 3,
  is_demo: false,
  conversation: {
    contact: {
      stage: { system_kind: 'new_lead' as string },
    },
  },
};

let accessMessage: typeof message | null;
let accessError: unknown;
let rateCount: number;
let downloadError: unknown;
const insertedUsage: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];

const usageTable = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  gte: vi.fn(async () => ({ count: rateCount, error: null })),
  insert: vi.fn(async (row: Record<string, unknown>) => {
    insertedUsage.push(row);
    return { error: null };
  }),
};
const adminMessagesTable = {
  update: vi.fn((row: Record<string, unknown>) => {
    updates.push(row);
    return adminMessagesTable;
  }),
  eq: vi.fn(async () => ({ error: null })),
};
const download = vi.fn(async () => ({
  data: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/ogg' }),
  error: downloadError,
}));
const admin = {
  from: vi.fn((table: string) =>
    table === 'ai_usage_events' ? usageTable : adminMessagesTable,
  ),
  storage: {
    from: vi.fn(() => ({ download })),
  },
};
const accessTable = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(async () => ({
    data: accessMessage,
    error: accessError,
  })),
};
const supabase = {
  from: vi.fn(() => accessTable),
};

describe('transcribeAudioAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessMessage = { ...message };
    accessError = null;
    rateCount = 0;
    downloadError = null;
    insertedUsage.length = 0;
    updates.length = 0;
    mocks.getCurrentUser.mockResolvedValue(user);
    vi.mocked(createClient).mockResolvedValue(supabase as never);
    vi.mocked(createAdminClient).mockReturnValue(admin as never);
    vi.mocked(createTestChatProvider).mockReturnValue(null);
  });

  it('returns forbidden when the user cannot access the message', async () => {
    accessMessage = null;

    await expect(transcribeAudioAction(messageId)).resolves.toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(createTestChatProvider).not.toHaveBeenCalled();
  });

  it('returns not_ready unless the message is inbound ready audio', async () => {
    accessMessage = { ...message, media_status: 'pending' };

    await expect(transcribeAudioAction(messageId)).resolves.toEqual({
      ok: false,
      error: 'not_ready',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(createTestChatProvider).not.toHaveBeenCalled();
  });

  it('returns a cached transcript without rate checks or AI calls', async () => {
    accessMessage = { ...message, transcript: 'Transcrição existente.' };

    await expect(transcribeAudioAction(messageId)).resolves.toEqual({
      ok: true,
      transcript: 'Transcrição existente.',
      cached: true,
    });
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(createTestChatProvider).not.toHaveBeenCalled();
  });

  it('rate limits after 60 provider calls in the last hour', async () => {
    rateCount = 60;

    await expect(transcribeAudioAction(messageId)).resolves.toEqual({
      ok: false,
      error: 'rate_limited',
    });
    expect(createTestChatProvider).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('records live usage and saves the successful transcript', async () => {
    const provider = new ScriptedLlmProvider([]);
    vi.mocked(createTestChatProvider).mockReturnValue(provider);

    await expect(transcribeAudioAction(messageId)).resolves.toMatchObject({
      ok: true,
      transcript: 'Transcrição de teste',
      cached: false,
    });

    expect(download).toHaveBeenCalledWith('conversation/audio.ogg');
    expect(provider.transcriptionRequests).toHaveLength(1);
    expect(provider.transcriptionRequests[0]).toMatchObject({
      mimeType: 'audio/ogg',
      fileName: 'audio.ogg',
      durationSeconds: 3,
    });
    expect(insertedUsage).toHaveLength(1);
    expect(insertedUsage[0]).toMatchObject({
      purpose: 'transcription_on_demand',
      mode: 'live',
      conversation_id: message.conversation_id,
      user_id: user.id,
    });
    expect(updates).toEqual([{ transcript: 'Transcrição de teste' }]);
  });

  it('does not transcribe audio for a disqualified contact', async () => {
    const provider = new ScriptedLlmProvider([]);
    accessMessage = {
      ...message,
      conversation: {
        contact: {
          stage: { system_kind: 'disqualified' },
        },
      },
    };
    vi.mocked(createTestChatProvider).mockReturnValue(provider);

    await expect(transcribeAudioAction(messageId)).resolves.toEqual({
      ok: false,
      error: 'failed',
    });

    expect(provider.transcriptionRequests).toHaveLength(0);
    expect(insertedUsage).toHaveLength(0);
  });
});
