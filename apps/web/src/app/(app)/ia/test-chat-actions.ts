'use server';

import {
  getAgentVersion,
  getAiModels,
  GuardedLlm,
  runAgentTurn,
  toPreviousTurn,
} from '@zenthor/ai';
import { captureMessage } from '@sentry/nextjs';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { loadAgentInputs } from '@/lib/ai/agent-data';
import { nextRoundRobinSeller } from '@/lib/ai/round-robin';
import {
  SupabaseTurnRecorder,
  SupabaseUsageRecorder,
} from '@/lib/ai/recorders';
import { createSimulationEnvironment } from '@/lib/ai/simulation-env';
import { buildTestAnnotations } from '@/lib/ai/test-chat-annotations';
import { createTestChatProvider } from '@/lib/ai/test-chat-provider';
import { ptBR } from '@/lib/i18n/pt-BR';

const testTurnInputSchema = z
  .object({
    sessionId: z.string().uuid(),
    transcript: z
      .array(
        z
          .object({
            role: z.enum(['customer', 'ai']),
            text: z.string().min(1).max(2000),
          })
          .strict(),
      )
      .min(1)
      .max(40),
    contact: z
      .object({
        name: z.string().max(80).nullable(),
        nameFromProfile: z.boolean().optional().default(false),
        city: z.string().max(60).nullable(),
        modelInterestProductId: z.string().uuid().nullable(),
        inGoiania: z.boolean().nullable().optional().default(null),
        purchaseType: z
          .enum(['own_use', 'resale', 'wholesale', 'rental'])
          .nullable()
          .optional()
          .default(null),
        paymentInterest: z
          .array(z.enum(['pix', 'credit_card', 'financing', 'other']))
          .optional()
          .default([]),
        colorInterest: z.string().max(60).nullable().optional().default(null),
        usage: z
          .enum(['work', 'leisure', 'both'])
          .nullable()
          .optional()
          .default(null),
        dailyDistanceKm: z
          .number()
          .int()
          .min(0)
          .max(1000)
          .nullable()
          .optional()
          .default(null),
      })
      .strict(),
  })
  .strict()
  .refine((input) => input.transcript.at(-1)?.role === 'customer');

const turnErrorCopy = ptBR.aiSettings.testChat.errors;

export async function runAiTestTurnAction(input: unknown) {
  const user = await getCurrentUser();
  if (!user.permissions.includes('ai.configure')) {
    return { ok: false as const, error: 'forbidden' as const };
  }

  const parsed = testTurnInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: 'invalid_input' as const };
  }

  const admin = createAdminClient();
  const now = new Date();
  const { count, error: rateLimitError } = await admin
    .from('ai_usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('purpose', 'test_reply')
    .gte('created_at', new Date(now.getTime() - 60 * 60 * 1000).toISOString());

  if (rateLimitError) {
    captureMessage('ai_test_rate_limit_check_failed', { level: 'error' });
    return { ok: false as const, error: 'rate_limited' as const };
  }
  if ((count ?? 0) >= 120) {
    return { ok: false as const, error: 'rate_limited' as const };
  }

  const { data: previousTurnRows, error: previousTurnsError } = await admin
    .from('ai_turns')
    .select('created_at, output, tool_calls')
    .eq('test_session_id', parsed.data.sessionId)
    .eq('mode', 'test')
    .is('error', null)
    .order('created_at', { ascending: false })
    .limit(20);
  if (previousTurnsError) {
    throw new Error('Could not load previous AI test turns.');
  }
  const previousTurns = (previousTurnRows ?? []).reverse().map((turn) => {
    const output =
      typeof turn.output === 'object' && turn.output !== null
        ? (turn.output as Record<string, unknown>)
        : {};
    return toPreviousTurn({
      createdAt: turn.created_at,
      plan: output.plan,
      toolCalls: turn.tool_calls,
    });
  });

  const supabase = await createClient();
  const inputs = await loadAgentInputs(supabase);
  const provider = createTestChatProvider();
  if (!provider) {
    return { ok: false as const, error: 'not_configured' as const };
  }

  const contactProduct = inputs.inventory.find(
    ({ productId }) => productId === parsed.data.contact.modelInterestProductId,
  );
  const contact = {
    status: 'lead' as const,
    name: parsed.data.contact.name,
    nameFromProfile: parsed.data.contact.nameFromProfile,
    city: parsed.data.contact.city,
    modelInterest: contactProduct
      ? {
          productId: contactProduct.productId,
          label: contactProduct.label,
        }
      : null,
    inGoiania: parsed.data.contact.inGoiania,
    purchaseType: parsed.data.contact.purchaseType,
    paymentInterest: parsed.data.contact.paymentInterest,
    colorInterest: parsed.data.contact.colorInterest,
    usage: parsed.data.contact.usage,
    dailyDistanceKm: parsed.data.contact.dailyDistanceKm,
  };
  const simulation = createSimulationEnvironment({
    inventory: inputs.inventory,
    photoCounts: inputs.photoCounts,
    contact,
    config: inputs.config,
    products: inputs.inventory,
    now,
  });
  const turnId = globalThis.crypto.randomUUID();
  const usageRecorder = new SupabaseUsageRecorder(admin);
  const history = parsed.data.transcript.map((message, index) => ({
    direction: message.role === 'customer' ? ('in' as const) : ('out' as const),
    senderKind:
      message.role === 'customer' ? ('contact' as const) : ('ai' as const),
    type: 'text',
    body: message.text,
    caption: null,
    transcript: null,
    imageUrl: null,
    createdAt: new Date(
      now.getTime() - (parsed.data.transcript.length - index - 1) * 1000,
    ).toISOString(),
  }));
  const result = await runAgentTurn({
    llm: new GuardedLlm(provider, usageRecorder),
    ctx: {
      purpose: 'test_reply',
      mode: 'test',
      conversationId: null,
      aiTurnId: turnId,
      userId: user.id,
      loadGuardState: async () => null,
    },
    model: getAiModels().chatModel,
    agentVersion: getAgentVersion(),
    config: inputs.config,
    contact,
    history,
    previousTurns,
    env: simulation,
    now,
  });

  try {
    await new SupabaseTurnRecorder(admin).record({
      ...result,
      id: turnId,
      conversationId: null,
      testSessionId: parsed.data.sessionId,
      mode: 'test',
    });
  } catch {
    captureMessage('ai_test_turn_recording_failed', { level: 'error' });
  }

  let seller: { id: string; name: string } | null = null;
  if (result.handoff) {
    seller = await nextRoundRobinSeller(admin);
  }

  return {
    ok: true as const,
    turnId,
    messages: [
      ...simulation.events.flatMap((event) =>
        event.kind === 'intro' ? [event.text] : [],
      ),
      ...result.messages,
    ],
    handoff: result.handoff !== null,
    annotations: buildTestAnnotations(
      result,
      simulation.events,
      inputs.config,
      seller,
    ),
    contact: simulation.getContact(),
    error: result.error
      ? (turnErrorCopy[result.error as keyof typeof turnErrorCopy] ??
        turnErrorCopy.provider_error)
      : null,
  };
}
