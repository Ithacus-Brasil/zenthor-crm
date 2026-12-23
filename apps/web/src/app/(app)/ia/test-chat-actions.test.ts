import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScriptedLlmProvider } from '@zenthor/ai';
import type { ChatResult, ToolCall } from '@zenthor/ai';
import type { CurrentUser } from '@/lib/auth/current-user';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadAgentInputs } from '@/lib/ai/agent-data';
import { nextRoundRobinSeller } from '@/lib/ai/round-robin';
import { createTestChatProvider } from '@/lib/ai/test-chat-provider';
import { makeAgentConfig, makeInventory } from '@/lib/ai/tests/fixtures';
import { runAiTestTurnAction } from './test-chat-actions';

const mocks = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureMessage: mocks.captureMessage,
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/current-user', () => ({
  getCurrentUser: mocks.getCurrentUser,
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));
vi.mock('@/lib/ai/agent-data', () => ({
  loadAgentInputs: vi.fn(),
}));
vi.mock('@/lib/ai/round-robin', () => ({
  nextRoundRobinSeller: vi.fn(),
}));
vi.mock('@/lib/ai/test-chat-provider', () => ({
  createTestChatProvider: vi.fn(),
}));

const user: CurrentUser = {
  id: '00000000-0000-4000-8000-000000000010',
  fullName: 'Ana',
  email: 'ana@example.test',
  roleKey: 'admin',
  roleName: 'Admin',
  permissions: ['ai.configure'],
};

const input = {
  sessionId: '00000000-0000-4000-8000-000000000011',
  transcript: [{ role: 'customer', text: 'Oi, tudo bem?' }],
  contact: {
    name: null,
    city: null,
    modelInterestProductId: null,
  },
};

function response(
  content: string | null,
  toolCalls: ToolCall[] = [],
): ChatResult {
  if (content !== null) {
    try {
      const value: unknown = JSON.parse(content);
      if (
        typeof value === 'object' &&
        value !== null &&
        'messages' in value &&
        'notes' in value &&
        !('slots' in value)
      ) {
        content = JSON.stringify({
          ...value,
          slots: {
            name: null,
            city: null,
            model_interest: null,
            color: null,
            in_goiania: null,
            purchase_type: null,
            payment_interest: [],
            usage: null,
            daily_distance_km: null,
          },
        });
      }
    } catch {}
  }

  return {
    content,
    toolCalls,
    usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 5 },
    model: 'gpt-4.1-mini',
    latencyMs: 4,
  };
}

const insertedUsage: Record<string, unknown>[] = [];
const insertedTurns: Record<string, unknown>[] = [];
let rateCount = 0;
const usageTable = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  gte: vi.fn(async () => ({ count: rateCount, error: null })),
  insert: vi.fn(async (record: Record<string, unknown>) => {
    insertedUsage.push(record);
    return { error: null };
  }),
};
const turnsTable = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn(async () => ({ data: [], error: null })),
  insert: vi.fn(async (record: Record<string, unknown>) => {
    insertedTurns.push(record);
    return { error: null };
  }),
};
const admin = {
  from: vi.fn((table: string) =>
    table === 'ai_usage_events' ? usageTable : turnsTable,
  ),
};

function setProvider(...responses: ChatResult[]) {
  vi.mocked(createTestChatProvider).mockReturnValue(
    new ScriptedLlmProvider(responses),
  );
}

describe('runAiTestTurnAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertedUsage.length = 0;
    insertedTurns.length = 0;
    rateCount = 0;
    mocks.getCurrentUser.mockResolvedValue(user);
    vi.mocked(createAdminClient).mockReturnValue(admin as never);
    vi.mocked(createClient).mockResolvedValue({} as never);
    vi.mocked(loadAgentInputs).mockResolvedValue({
      config: makeAgentConfig(),
      inventory: makeInventory(),
      photoCounts: new Map(),
    });
    vi.mocked(nextRoundRobinSeller).mockResolvedValue(null);
    vi.mocked(createTestChatProvider).mockReturnValue(null);
  });

  it('forbids users without ai.configure', async () => {
    mocks.getCurrentUser.mockResolvedValue({
      ...user,
      permissions: [],
    });

    await expect(runAiTestTurnAction(input)).resolves.toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('rejects an invalid transcript', async () => {
    await expect(
      runAiTestTurnAction({ ...input, transcript: [] }),
    ).resolves.toEqual({ ok: false, error: 'invalid_input' });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns rate_limited at 120 test turns in the last hour', async () => {
    rateCount = 120;

    await expect(runAiTestTurnAction(input)).resolves.toEqual({
      ok: false,
      error: 'rate_limited',
    });
    expect(loadAgentInputs).not.toHaveBeenCalled();
  });

  it('returns not_configured before constructing the provider', async () => {
    await expect(runAiTestTurnAction(input)).resolves.toEqual({
      ok: false,
      error: 'not_configured',
    });
    expect(loadAgentInputs).toHaveBeenCalledOnce();
    expect(insertedUsage).toEqual([]);
    expect(insertedTurns).toEqual([]);
  });

  it('records usage and turn with the same pre-generated id', async () => {
    setProvider(
      response(
        JSON.stringify({
          messages: ['Oi! Como posso ajudar?'],
          notes: ['Regra: atender com gentileza'],
        }),
      ),
    );

    const result = await runAiTestTurnAction(input);

    expect(result).toMatchObject({
      ok: true,
      messages: ['Oi! Como posso ajudar?'],
      annotations: ['Regra: atender com gentileza'],
      contact: { nameFromProfile: false },
      error: null,
    });
    if (!result.ok) throw new Error('expected successful test turn');
    expect(insertedUsage).toHaveLength(1);
    expect(insertedTurns).toHaveLength(1);
    expect(insertedUsage[0]).toMatchObject({
      ai_turn_id: result.turnId,
      user_id: user.id,
    });
    expect(insertedTurns[0]).toMatchObject({
      id: result.turnId,
      test_session_id: input.sessionId,
      mode: 'test',
      conversation_id: null,
    });
    expect(insertedTurns[0]?.output).toMatchObject({
      messages: ['Oi! Como posso ajudar?'],
      plan: null,
      agentVersion: 'v1',
      slots: {
        name: null,
        city: null,
        model_interest: null,
        color: null,
        in_goiania: null,
        purchase_type: null,
        payment_interest: [],
        usage: null,
        daily_distance_km: null,
      },
      violations: [],
    });
  });

  it('applies and records structured contact slots in the simulation', async () => {
    vi.mocked(loadAgentInputs).mockResolvedValue({
      config: makeAgentConfig({ handoff_on_qualified: false }),
      inventory: makeInventory(),
      photoCounts: new Map(),
    });
    setProvider(
      response(
        JSON.stringify({
          messages: ['Entendi, Ana.'],
          notes: [],
          slots: {
            name: 'Ana',
            city: 'Goiânia',
            model_interest: 'Zenthor ZTX',
            color: 'Azul petróleo',
            in_goiania: true,
            purchase_type: 'rental',
            payment_interest: ['pix'],
            usage: 'work',
            daily_distance_km: 22,
          },
        }),
      ),
    );

    const result = await runAiTestTurnAction({
      ...input,
      transcript: [
        {
          role: 'customer',
          text: 'Meu nome é Ana, moro em Goiânia, quero uma Zenthor ZTX azul petróleo para aluguel e uso no trabalho. Posso ir até a loja e rodo 22 km por dia.',
        },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      annotations: [
        'Nome salvo: Ana',
        'Cidade salva: Goiânia',
        'Modelo de interesse: Zenthor ZTX',
        'Está em Goiânia: sim',
        'Tipo de compra: aluguel',
        'Pagamento: Pix',
        'Cor: Azul petróleo',
        'Uso: trabalho',
        'Km por dia: 22 km',
      ],
    });
    expect(insertedTurns[0]?.output).toMatchObject({
      slots: {
        name: 'Ana',
        city: 'Goiânia',
        model_interest: 'Zenthor ZTX',
        color: 'Azul petróleo',
        in_goiania: true,
        purchase_type: 'rental',
        payment_interest: ['pix'],
        usage: 'work',
        daily_distance_km: 22,
      },
      violations: [],
    });
  });

  it('renders a handoff transition with the next seller', async () => {
    const handoffCall: ToolCall = {
      id: 'call-handoff',
      name: 'handoff',
      arguments: JSON.stringify({
        reason: 'human_request',
        qualification_complete: false,
        question: null,
      }),
    };
    setProvider(
      response(null, [handoffCall]),
      response(JSON.stringify({ messages: ['Vou chamar alguém.'], notes: [] })),
    );
    vi.mocked(nextRoundRobinSeller).mockResolvedValue({
      id: 'seller-1',
      name: 'Marina',
    });

    const result = await runAiTestTurnAction(input);

    expect(result).toMatchObject({
      ok: true,
      handoff: true,
      messages: expect.arrayContaining([
        expect.stringMatching(
          /^Um dos nossos vendedores (já te chama aqui\.|te chama assim que a loja abrir\.)$/,
        ),
      ]),
      annotations: ['Passaria para Marina · cliente pediu uma pessoa'],
    });
    expect(result).not.toHaveProperty('transitionMessage');
    expect(nextRoundRobinSeller).toHaveBeenCalledWith(admin);
  });

  it('uses the fixed closing when the rotation is empty', async () => {
    const handoffCall: ToolCall = {
      id: 'call-handoff',
      name: 'handoff',
      arguments: JSON.stringify({
        reason: 'human_request',
        qualification_complete: false,
        question: null,
      }),
    };
    setProvider(
      response(null, [handoffCall]),
      response(JSON.stringify({ messages: ['Vou chamar alguém.'], notes: [] })),
    );
    vi.mocked(nextRoundRobinSeller).mockResolvedValue(null);

    const result = await runAiTestTurnAction(input);

    expect(result).toMatchObject({
      ok: true,
      handoff: true,
      messages: expect.arrayContaining([
        expect.stringMatching(
          /^Um dos nossos vendedores (já te chama aqui\.|te chama assim que a loja abrir\.)$/,
        ),
      ]),
    });
    expect(result).not.toHaveProperty('transitionMessage');
    expect(nextRoundRobinSeller).toHaveBeenCalledWith(admin);
  });
});
