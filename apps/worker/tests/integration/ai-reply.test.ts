import { randomUUID } from 'node:crypto';
import {
  ScriptedLlmProvider,
  fakeTranscription,
  handoffClosingMessage,
} from '@zenthor/ai';
import type {
  ChatRequest,
  ChatResult,
  LlmProvider,
  ReplySlots,
  TranscriptionRequest,
} from '@zenthor/ai';
import {
  TIMEZONE,
  zonedLocalDayKey,
  zonedLocalTimeToDate,
} from '@zenthor/core';
import { Pool } from 'pg';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { InboundProcessor } from '../../src/inbound/processor.js';
import { parseConfig } from '../../src/config.js';
import { loadAgentInputs } from '../../src/ai/agent-data.js';
import {
  createAiReplyHandler,
  handoffNotificationTimes,
  replyClientId,
} from '../../src/jobs/ai-reply.js';
import { createFollowUpDraftHandler } from '../../src/jobs/follow-up-draft.js';
import type { InboundMessage } from '../../src/channel/types.js';
import type { Job } from '../../src/jobs/runner.js';

const testPrefix = `t84-ai-reply-${randomUUID()}`;
const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const pool = new Pool({ connectionString: databaseUrl });
const logger = pino({ level: 'silent' });
const config = parseConfig({
  DATABASE_URL: databaseUrl,
  OPENAI_API_KEY: 'scripted-provider-only',
  AI_CHAT_MODEL: 'gpt-4.1-mini',
  AI_TRANSCRIBE_MODEL: 'gpt-4o-mini-transcribe',
  CHANNEL_PROVIDER: 'fake',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'scripted-provider-only',
});
const conversationIds: string[] = [];
const contactIds: string[] = [];
const productIds: string[] = [];
const userIds: string[] = [];
const taskIds: string[] = [];
const cadenceRunIds: string[] = [];
const stageMoveStageIds: string[] = [];

type ConversationOptions = {
  city?: string | null;
  inGoiania?: boolean | null;
  inbox?: 'sales' | 'other';
  paused?: boolean;
  optOut?: boolean;
  assigneeUserId?: string;
};

type MediaOptions = {
  type: 'audio' | 'image';
  path: string;
  mime: string;
  status: 'pending' | 'ready';
  size?: number;
  duration?: number;
};

let channelId = '';
let sellerId = '';
let originalAiEnabled = false;
let originalHandoffOnVisitScheduled = false;
let originalM9AiWritten = false;
let originalM9Template: string | null = null;
let originalRoundRobin:
  { last_user_id: string | null; updated_at: Date } | undefined;
let originalStageMoveRules: {
  rule_key: string;
  stage_id: string | null;
}[] = [];

function finalResult(
  messages: string[],
  slots: Partial<ReplySlots> = {},
): ChatResult {
  return {
    content: JSON.stringify({
      messages,
      notes: [],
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
        ...slots,
      },
    }),
    toolCalls: [],
    usage: { inputTokens: 25, cachedInputTokens: 0, outputTokens: 8 },
    model: config.AI_CHAT_MODEL!,
    latencyMs: 1,
  };
}

function toolResult(
  name: string,
  args: unknown,
  id = randomUUID(),
): ChatResult {
  return {
    content: null,
    toolCalls: [{ id, name, arguments: JSON.stringify(args) }],
    usage: { inputTokens: 15, cachedInputTokens: 0, outputTokens: 5 },
    model: config.AI_CHAT_MODEL!,
    latencyMs: 1,
  };
}

function scriptedProvider(...steps: (ChatResult | Error)[]) {
  return new ScriptedLlmProvider(steps);
}

async function createSeller(): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into auth.users (
       id, email, raw_app_meta_data, raw_user_meta_data
     ) values ($1, $2, '{"role":"seller"}', '{"full_name":"T8.4 Test Seller"}')`,
    [id, `${testPrefix}-${id}@example.test`],
  );
  await pool.query(
    `update public.profiles
     set rr_enabled = true, rr_order = 1
     where id = $1`,
    [id],
  );
  userIds.push(id);
  return id;
}

async function createConversation(options: ConversationOptions = {}): Promise<{
  conversationId: string;
  contactId: string;
  phone: string;
  jid: string;
}> {
  const contactId = randomUUID();
  const conversationId = randomUUID();
  const digits = `1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
  const phone = `+${digits}`;
  const jid = `${digits}@s.whatsapp.net`;
  const assigneeUserId = options.assigneeUserId ?? null;
  const assigneeKind = assigneeUserId ? 'user' : 'none';
  await pool.query(
    `insert into public.contacts (
       id, phone_e164, wa_jid, city, in_goiania, stage_id, assignee_kind,
       assignee_user_id, opt_out
     ) values (
       $1, $2, $3, $4, $5,
       (select id from public.pipeline_stages where system_kind = 'new_lead'),
       $6::public.assignee_kind, $7, $8
     )`,
    [
      contactId,
      phone,
      jid,
      options.city ?? null,
      options.inGoiania ?? null,
      assigneeKind,
      assigneeUserId,
      options.optOut ?? false,
    ],
  );
  await pool.query(
    `insert into public.conversations (
       id, channel_id, contact_id, inbox, ai_paused
     ) values ($1, $2, $3, $4::public.inbox_kind, $5)`,
    [
      conversationId,
      channelId,
      contactId,
      options.inbox ?? 'sales',
      options.paused ?? false,
    ],
  );
  conversationIds.push(conversationId);
  contactIds.push(contactId);
  return { conversationId, contactId, phone, jid };
}

async function createInboundMessage(
  conversationId: string,
  options: {
    body?: string | null;
    caption?: string | null;
    media?: MediaOptions;
  } = {},
): Promise<string> {
  const id = randomUUID();
  const media = options.media;
  await pool.query(
    `insert into public.messages (
       id, conversation_id, channel_id, direction, sender_kind, type,
       body, caption, status, media_status, media_path, media_mime,
       media_size, media_duration_s, wa_timestamp
     ) values (
       $1, $2, $3, 'in', 'contact', $4::public.message_type,
       $5, $6, 'received', $7::public.media_status, $8, $9, $10, $11,
       pg_catalog.now()
     )`,
    [
      id,
      conversationId,
      channelId,
      media?.type ?? 'text',
      options.body ?? null,
      options.caption ?? null,
      media?.status ?? 'none',
      media?.path ?? null,
      media?.mime ?? null,
      media?.size ?? null,
      media?.duration ?? null,
    ],
  );
  return id;
}

async function createProductWithPhoto(
  options: {
    model?: string;
    quantity?: number;
    active?: boolean;
  } = {},
): Promise<{
  productId: string;
  variantId: string;
  mediaId: string;
}> {
  const productId = randomUUID();
  const variantId = randomUUID();
  const mediaId = randomUUID();
  await pool.query(
    `insert into public.products (
       id, brand, model, price, active, power_w, top_speed_kmh, range_km
     ) values ($1, 'T84', $2, 12000, $3, 500, 45, 60)`,
    [productId, options.model ?? 'ZTX', options.active ?? true],
  );
  await pool.query(
    `insert into public.product_variants (id, product_id, color, quantity)
     values ($1, $2, 'Branca', $3)`,
    [variantId, productId, options.quantity ?? 2],
  );
  await pool.query(
    `insert into public.product_media (
       id, product_id, variant_id, storage_path, mime, kind, position
     ) values ($1, $2, $3, $4, 'image/png', 'image', 0)`,
    [mediaId, productId, variantId, `products/${productId}/${mediaId}.png`],
  );
  productIds.push(productId);
  return { productId, variantId, mediaId };
}

function inboundEvent(
  conversation: Awaited<ReturnType<typeof createConversation>>,
  options: { fromMe?: boolean; body?: string } = {},
): InboundMessage {
  return {
    providerMessageId: `${testPrefix}-${randomUUID()}`,
    chatJid: conversation.jid,
    phoneE164: conversation.phone,
    fromMe: options.fromMe ?? false,
    timestamp: new Date(),
    pushName: 'T8.4 Test',
    type: 'text',
    body: options.body ?? 'Olá',
    caption: null,
    quotedProviderMessageId: null,
    reactionTargetId: null,
    adReferral: null,
  };
}

function processor() {
  return new InboundProcessor({
    pool,
    channelId,
    logger,
    aiDebounceMs: 0,
    retryDelaysMs: [],
  });
}

async function queuedReplyCount(conversationId: string): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(
    `select count(*)::integer as count
     from public.jobs
     where type = 'ai.reply'
       and payload ->> 'conversationId' = $1`,
    [conversationId],
  );
  return rows[0]?.count ?? 0;
}

function makeJob(
  conversationId: string,
  messageId: string,
  id: string = randomUUID(),
): Job {
  return {
    id,
    type: 'ai.reply',
    payload: { conversationId, messageId },
    attempts: 1,
    max_attempts: 5,
  };
}

async function invokeReply(
  handler: ReturnType<typeof createAiReplyHandler>,
  job: Job,
): Promise<void> {
  await handler(job, { logger, pool, provider: null, config });
}

async function createVisitTime(): Promise<Date> {
  const { rows: hours } = await pool.query<{
    weekday: number;
    opens_at: string;
    closed: boolean;
  }>(
    `select weekday, opens_at::text, closed
     from public.opening_hours`,
  );
  const byWeekday = new Map(hours.map((row) => [row.weekday, row]));
  const today = zonedLocalDayKey(new Date(), TIMEZONE);
  for (let offset = 1; offset <= 30; offset += 1) {
    const day = new Date(`${today}T12:00:00.000Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    const dayKey = day.toISOString().slice(0, 10);
    const weekday = day.getUTCDay();
    const hoursForDay = byWeekday.get(weekday);
    if (!hoursForDay || hoursForDay.closed) continue;
    const start = zonedLocalTimeToDate(
      dayKey,
      hoursForDay.opens_at.slice(0, 5),
      TIMEZONE,
    );
    const { rows } = await pool.query<{ fits: boolean }>(
      `select public.visit_fits_opening_hours($1::timestamptz, 60) as fits`,
      [start],
    );
    if (rows[0]?.fits) return start;
  }
  throw new Error(
    'No suitable opening time was found for the integration test.',
  );
}

beforeAll(async () => {
  const { rows: channels } = await pool.query<{ id: string }>(
    'select id from public.channels order by created_at limit 1',
  );
  channelId = channels[0]?.id ?? '';
  if (!channelId)
    throw new Error('No channel is available for AI reply tests.');

  const { rows: settings } = await pool.query<{
    enabled: boolean;
    handoff_on_visit_scheduled: boolean;
  }>(
    `select enabled, handoff_on_visit_scheduled
     from public.ai_settings where id = 1`,
  );
  originalAiEnabled = settings[0]?.enabled ?? false;
  originalHandoffOnVisitScheduled =
    settings[0]?.handoff_on_visit_scheduled ?? true;
  const { rows: stageMoveRules } = await pool.query<{
    rule_key: string;
    stage_id: string | null;
  }>(
    `select rule_key, stage_id
     from public.stage_move_rules
     where rule_key in ('new_contact', 'ai_start')`,
  );
  originalStageMoveRules = stageMoveRules;
  const { rows: m9Rows } = await pool.query<{
    ai_written: boolean;
    template: string;
  }>(
    `select ai_written, template
     from public.automation_messages
     where code = 'M9'::public.automation_code`,
  );
  originalM9AiWritten = m9Rows[0]?.ai_written ?? false;
  originalM9Template = m9Rows[0]?.template ?? null;
  await pool.query(
    `update public.ai_settings
     set enabled = true, handoff_on_visit_scheduled = true
     where id = 1`,
  );

  const { rows: rrRows } = await pool.query<{
    last_user_id: string | null;
    updated_at: Date;
  }>(
    'select last_user_id, updated_at from public.round_robin_state where id = 1',
  );
  originalRoundRobin = rrRows[0];
  sellerId = await createSeller();
});

afterAll(async () => {
  try {
    if (conversationIds.length > 0) {
      await pool.query(
        `delete from public.jobs
         where payload ->> 'conversationId' = any($1::text[])`,
        [conversationIds],
      );
      await pool.query(
        `delete from public.ai_usage_events
         where conversation_id = any($1::uuid[])`,
        [conversationIds],
      );
      await pool.query(
        `delete from public.ai_turns
         where conversation_id = any($1::uuid[])`,
        [conversationIds],
      );
      await pool.query(
        'delete from public.visits where contact_id = any($1::uuid[])',
        [contactIds],
      );
      if (taskIds.length > 0) {
        await pool.query(
          'delete from public.tasks where id = any($1::uuid[])',
          [taskIds],
        );
      }
      if (cadenceRunIds.length > 0) {
        await pool.query(
          'delete from public.cadence_runs where id = any($1::uuid[])',
          [cadenceRunIds],
        );
      }
      await pool.query(
        'delete from public.conversations where id = any($1::uuid[])',
        [conversationIds],
      );
    }
    if (contactIds.length > 0) {
      await pool.query(
        'delete from public.contacts where id = any($1::uuid[])',
        [contactIds],
      );
    }
    if (stageMoveStageIds.length > 0) {
      await pool.query(
        'delete from public.pipeline_stages where id = any($1::uuid[])',
        [stageMoveStageIds],
      );
    }
    if (productIds.length > 0) {
      await pool.query(
        'delete from public.products where id = any($1::uuid[])',
        [productIds],
      );
    }
    if (userIds.length > 0) {
      await pool.query('delete from auth.users where id = any($1::uuid[])', [
        userIds,
      ]);
    }
  } finally {
    try {
      if (originalRoundRobin) {
        await pool.query(
          `update public.round_robin_state
           set last_user_id = $1, updated_at = $2
           where id = 1`,
          [originalRoundRobin.last_user_id, originalRoundRobin.updated_at],
        );
      }
      await pool.query(
        `update public.ai_settings
         set enabled = $1, handoff_on_visit_scheduled = $2
         where id = 1`,
        [originalAiEnabled, originalHandoffOnVisitScheduled],
      );
      if (originalM9Template !== null) {
        await pool.query(
          `update public.automation_messages
           set ai_written = $1, template = $2
           where code = 'M9'::public.automation_code`,
          [originalM9AiWritten, originalM9Template],
        );
      }
    } finally {
      await pool.end();
    }
  }
});

describe('ai.reply worker integration', () => {
  it('gates inbound jobs and drops import, fromMe, and duplicate messages', async () => {
    const disabled = await createConversation();
    const disabledEvent = inboundEvent(disabled);
    await pool.query(
      'update public.ai_settings set enabled = false where id = 1',
    );
    await processor().handle(disabledEvent);
    expect(await queuedReplyCount(disabled.conversationId)).toBe(0);

    const fake = scriptedProvider(finalResult(['Não deve chamar o provedor.']));
    const handler = createAiReplyHandler({ createProvider: () => fake });
    const invokeForEvent = async (
      conversation: Awaited<ReturnType<typeof createConversation>>,
      event: InboundMessage,
    ) => {
      const { rows } = await pool.query<{ id: string }>(
        `select id from public.messages
         where channel_id = $1 and provider_message_id = $2`,
        [channelId, event.providerMessageId],
      );
      if (rows[0]) {
        await invokeReply(
          handler,
          makeJob(conversation.conversationId, rows[0].id),
        );
      }
    };
    await invokeForEvent(disabled, disabledEvent);
    expect(fake.requests).toHaveLength(0);

    await pool.query(
      'update public.ai_settings set enabled = true where id = 1',
    );

    const paused = await createConversation({ paused: true });
    const pausedEvent = inboundEvent(paused);
    await processor().handle(pausedEvent);
    const otherInbox = await createConversation({ inbox: 'other' });
    const otherInboxEvent = inboundEvent(otherInbox);
    await processor().handle(otherInboxEvent);
    const optedOut = await createConversation({ optOut: true });
    const optedOutEvent = inboundEvent(optedOut);
    await processor().handle(optedOutEvent);
    const assigned = await createConversation({ assigneeUserId: sellerId });
    const assignedEvent = inboundEvent(assigned);
    await processor().handle(assignedEvent);

    const imported = await createConversation();
    await processor().handleHistory({
      messages: [inboundEvent(imported)],
      contacts: [],
      chats: [],
    });
    const fromMe = await createConversation();
    await processor().handle(inboundEvent(fromMe, { fromMe: true }));
    expect(await queuedReplyCount(paused.conversationId)).toBe(0);
    expect(await queuedReplyCount(otherInbox.conversationId)).toBe(0);
    expect(await queuedReplyCount(optedOut.conversationId)).toBe(0);
    expect(await queuedReplyCount(assigned.conversationId)).toBe(0);
    expect(await queuedReplyCount(imported.conversationId)).toBe(0);
    expect(await queuedReplyCount(fromMe.conversationId)).toBe(0);

    const duplicate = await createConversation();
    const duplicateEvent = inboundEvent(duplicate);
    await processor().handle(duplicateEvent);
    await processor().handle(duplicateEvent);
    expect(await queuedReplyCount(duplicate.conversationId)).toBe(1);

    await invokeForEvent(paused, pausedEvent);
    await invokeForEvent(otherInbox, otherInboxEvent);
    await invokeForEvent(optedOut, optedOutEvent);
    await invokeForEvent(assigned, assignedEvent);
    expect(fake.requests).toHaveLength(0);
  });

  it('does not reply to an unpaused conversation for a disqualified contact', async () => {
    const conversation = await createConversation();
    await pool.query('delete from public.conversations where id = $1', [
      conversation.conversationId,
    ]);

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(`select set_config('app.pipeline_rpc', 'on', true)`);
      await client.query(
        `update public.contacts
         set stage_id = (
           select id from public.pipeline_stages
           where system_kind = 'disqualified'
         )
         where id = $1`,
        [conversation.contactId],
      );
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }

    const newConversationId = randomUUID();
    conversationIds.push(newConversationId);
    await pool.query(
      `insert into public.conversations (
         id, channel_id, contact_id, inbox, ai_paused
       ) values ($1, $2, $3, 'sales', false)`,
      [newConversationId, channelId, conversation.contactId],
    );
    await pool.query(
      'update public.ai_settings set enabled = true where id = 1',
    );

    const messageId = await createInboundMessage(newConversationId, {
      body: 'Quero saber mais.',
    });
    const provider = scriptedProvider(
      finalResult(['Esta resposta não deve ser enviada.']),
    );

    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(newConversationId, messageId),
    );

    const { rows: guardRows } = await pool.query<{
      ai_paused: boolean;
      system_kind: string | null;
    }>(
      `select conversation.ai_paused, stage.system_kind
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       left join public.pipeline_stages as stage on stage.id = contact.stage_id
       where conversation.id = $1`,
      [newConversationId],
    );
    expect(guardRows[0]).toEqual({
      ai_paused: false,
      system_kind: 'disqualified',
    });
    expect(provider.requests).toHaveLength(0);

    const { rows: aiMessages } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [newConversationId],
    );
    expect(aiMessages[0]?.count).toBe(0);
  });

  it('supersedes an overlapping reply and answers both messages in the next job', async () => {
    const conversation = await createConversation();
    const firstMessageId = await createInboundMessage(
      conversation.conversationId,
      { body: 'Mensagem A' },
    );
    const firstProvider: LlmProvider = {
      async chat(request: ChatRequest) {
        void request;
        await processor().handle(
          inboundEvent(conversation, { body: 'Mensagem B' }),
        );
        return finalResult(['Resposta A']);
      },
      async transcribe(request: TranscriptionRequest) {
        return fakeTranscription(request);
      },
    };

    await invokeReply(
      createAiReplyHandler({ createProvider: () => firstProvider }),
      makeJob(conversation.conversationId, firstMessageId, 'job-follow-up-a'),
    );

    const { rows: firstTurn } = await pool.query<{ error: string | null }>(
      `select error
       from public.ai_turns
       where conversation_id = $1
       order by created_at`,
      [conversation.conversationId],
    );
    expect(firstTurn).toEqual([{ error: 'superseded' }]);

    const { rows: firstReplies } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(firstReplies).toEqual([]);

    const { rows: followUps } = await pool.query<{ id: string }>(
      `select id
       from public.messages
       where conversation_id = $1
         and direction = 'in'
         and body = 'Mensagem B'`,
      [conversation.conversationId],
    );
    expect(followUps).toHaveLength(1);

    const secondProvider = scriptedProvider(finalResult(['Resposta B']));
    await invokeReply(
      createAiReplyHandler({ createProvider: () => secondProvider }),
      makeJob(conversation.conversationId, followUps[0]!.id, 'job-follow-up-b'),
    );

    const { rows: replies } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'
       order by seq`,
      [conversation.conversationId],
    );
    expect(replies.map(({ body }) => body)).toEqual(['Resposta B']);
    expect(JSON.stringify(secondProvider.requests[0]?.messages)).toContain(
      'Mensagem A',
    );
    expect(JSON.stringify(secondProvider.requests[0]?.messages)).toContain(
      'Mensagem B',
    );
  });

  it('runs a follow-up whose trigger precedes an existing AI reply', async () => {
    const conversation = await createConversation();
    await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem A',
    });
    const followUpId = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem B',
    });
    await pool.query(
      `insert into public.messages (
         conversation_id, channel_id, direction, sender_kind, type,
         body, status, client_id
       ) values ($1, $2, 'out', 'ai', 'text', 'Resposta existente', 'sent', $3)`,
      [conversation.conversationId, channelId, randomUUID()],
    );

    const provider = scriptedProvider(finalResult(['Resposta B']));
    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, followUpId, 'job-follow-up-race'),
    );

    const { rows: replies } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'
       order by seq`,
      [conversation.conversationId],
    );
    expect(replies.map(({ body }) => body)).toEqual([
      'Resposta existente',
      'Resposta B',
    ]);
  });

  it('skips a media-retry job after the trigger message already replied', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId);
    const originalJob = makeJob(
      conversation.conversationId,
      messageId,
      'job-original-reply',
    );
    const retryJob = {
      ...makeJob(conversation.conversationId, messageId, 'job-media-retry'),
      payload: {
        conversationId: conversation.conversationId,
        messageId,
        mediaAttempt: 1,
      },
    };
    const provider = scriptedProvider(finalResult(['Uma resposta']));
    const handler = createAiReplyHandler({ createProvider: () => provider });

    await invokeReply(handler, originalJob);
    const { rows: before } = await pool.query<{
      turns: number;
      replies: number;
    }>(
      `select
         (select count(*)::integer from public.ai_turns
          where conversation_id = $1) as turns,
         (select count(*)::integer from public.messages
          where conversation_id = $1 and sender_kind = 'ai') as replies`,
      [conversation.conversationId],
    );
    expect(before[0]).toEqual({ turns: 1, replies: 1 });
    const { rows: messageRows } = await pool.query<{ client_id: string }>(
      `select client_id
       from public.messages
       where conversation_id = $1 and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(messageRows[0]?.client_id).toBe(replyClientId(messageId, 'reply:0'));

    await invokeReply(handler, retryJob);

    const { rows: after } = await pool.query<{
      turns: number;
      replies: number;
    }>(
      `select
         (select count(*)::integer from public.ai_turns
          where conversation_id = $1) as turns,
         (select count(*)::integer from public.messages
          where conversation_id = $1 and sender_kind = 'ai') as replies`,
      [conversation.conversationId],
    );
    expect(after[0]).toEqual(before[0]);
    expect(provider.requests).toHaveLength(1);
  });

  it('does not let a newer reaction stale an eligible reply', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem A',
    });
    await pool.query(
      `insert into public.messages (
         id, conversation_id, channel_id, direction, sender_kind,
         type, body, status
       ) values ($1, $2, $3, 'in', 'contact', 'reaction', '❤️', 'received')`,
      [randomUUID(), conversation.conversationId, channelId],
    );
    const provider = scriptedProvider(finalResult(['Resposta A']));

    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, messageId),
    );

    expect(provider.requests).toHaveLength(1);
    const { rows } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(rows).toEqual([{ body: 'Resposta A' }]);
  });

  it('answers the remaining inbound when the trigger message was revoked', async () => {
    const conversation = await createConversation();
    await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem A',
    });
    const messageB = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem B',
    });
    await pool.query(
      `select public.move_message_to_deleted($1, 'contact', null::uuid)`,
      [messageB],
    );
    const provider = scriptedProvider(finalResult(['Resposta A']));

    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, messageB),
    );

    expect(provider.requests).toHaveLength(1);
    expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
      'Mensagem A',
    );
    expect(JSON.stringify(provider.requests[0]?.messages)).not.toContain(
      'Mensagem B',
    );
    const { rows: replies } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(replies).toEqual([{ body: 'Resposta A' }]);
  });

  it('does not let a revoked newer inbound stale an earlier reply job', async () => {
    const conversation = await createConversation();
    const messageA = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem A',
    });
    const messageB = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem B',
    });
    await pool.query(
      `select public.move_message_to_deleted($1, 'contact', null::uuid)`,
      [messageB],
    );
    const provider = scriptedProvider(finalResult(['Resposta A']));

    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, messageA),
    );

    expect(provider.requests).toHaveLength(1);
    expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
      'Mensagem A',
    );
    expect(JSON.stringify(provider.requests[0]?.messages)).not.toContain(
      'Mensagem B',
    );
    const { rows: replies } = await pool.query<{ body: string }>(
      `select body
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(replies).toEqual([{ body: 'Resposta A' }]);
  });

  it('completes a job without replying when its only inbound trigger was revoked', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Mensagem B',
    });
    await pool.query(
      `select public.move_message_to_deleted($1, 'contact', null::uuid)`,
      [messageId],
    );
    const provider = scriptedProvider(finalResult(['Não enviar']));

    await expect(
      invokeReply(
        createAiReplyHandler({ createProvider: () => provider }),
        makeJob(conversation.conversationId, messageId),
      ),
    ).resolves.toBeUndefined();

    expect(provider.requests).toHaveLength(0);
    expect(await queuedReplyCount(conversation.conversationId)).toBe(0);
    const { rows: replies } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(replies[0]?.count).toBe(0);
  });

  it('coalesces bursts, preserves reply order, and links usage to the turn', async () => {
    const conversation = await createConversation();
    const inboundProcessor = processor();
    const historical = inboundEvent(conversation, {
      body: 'imported older history',
    });
    historical.timestamp = new Date(Date.now() - 86_400_000);
    await inboundProcessor.handleHistory({
      messages: [historical],
      contacts: [],
      chats: [],
    });
    const events = [
      inboundEvent(conversation, { body: 'primeira mensagem' }),
      inboundEvent(conversation, { body: 'segunda mensagem' }),
      inboundEvent(conversation, { body: 'terceira mensagem' }),
    ];
    for (const event of events) await inboundProcessor.handle(event);

    const { rows: jobs } = await pool.query<{
      id: string;
      payload: { conversationId: string; messageId: string };
    }>(
      `select job.id, job.payload
       from public.jobs as job
       join public.messages as message
         on message.id = (job.payload ->> 'messageId')::uuid
       where job.type = 'ai.reply'
         and job.payload ->> 'conversationId' = $1
       order by message.seq`,
      [conversation.conversationId],
    );
    expect(jobs).toHaveLength(3);
    const provider = scriptedProvider(
      finalResult(['Primeira resposta.', 'Segunda resposta.']),
    );
    const handler = createAiReplyHandler({ createProvider: () => provider });
    for (const job of jobs) {
      await invokeReply(
        handler,
        makeJob(conversation.conversationId, job.payload.messageId, job.id),
      );
    }

    expect(provider.requests).toHaveLength(1);
    const { rows: turns } = await pool.query<{
      id: string;
      input: unknown;
      error: string | null;
    }>(
      `select id, input, error
       from public.ai_turns
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(turns).toHaveLength(1);
    expect(JSON.stringify(turns[0]?.input)).toContain('terceira mensagem');
    expect(JSON.stringify(turns[0]?.input)).toContain('imported older history');
    expect(turns[0]?.error).toBeNull();

    const { rows: replies } = await pool.query<{
      body: string;
      seq: number;
      status: string;
    }>(
      `select body, seq, status
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'
         and type = 'text'
       order by seq`,
      [conversation.conversationId],
    );
    expect(replies.map(({ body }) => body)).toEqual([
      'Primeira resposta.',
      'Segunda resposta.',
    ]);
    expect(replies.every(({ status }) => status === 'queued')).toBe(true);

    const { rows: usage } = await pool.query<{
      ai_turn_id: string;
      purpose: string;
    }>(
      `select ai_turn_id, purpose::text
       from public.ai_usage_events
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(usage).toHaveLength(1);
    expect(usage[0]?.ai_turn_id).toBe(turns[0]?.id);
    expect(usage[0]?.purpose).toBe('reply');

    const { rows: contactState } = await pool.query<{
      assignee_kind: string;
      system_kind: string | null;
    }>(
      `select contact.assignee_kind, stage.system_kind
       from public.contacts as contact
       left join public.pipeline_stages as stage on stage.id = contact.stage_id
       where contact.id = $1`,
      [conversation.contactId],
    );
    expect(contactState[0]).toEqual({
      assignee_kind: 'ai',
      system_kind: 'ai_handling',
    });
  });

  it('uses configured new-contact and AI-start stages for a new lead', async () => {
    const newContactStageId = randomUUID();
    const aiStartStageId = randomUUID();
    stageMoveStageIds.push(newContactStageId, aiStartStageId);

    try {
      const { rows: positions } = await pool.query<{ next_position: number }>(
        `select position - 1 as next_position
         from public.pipeline_stages
         where active and system_kind = 'qualified'`,
      );
      const nextPosition = positions[0]?.next_position ?? 1;
      await pool.query(
        `insert into public.pipeline_stages (
           id, name, phase, position, system_kind, active
         ) values
           ($1, $2, 'presales', $3, null, true),
           ($4, $5, 'presales', $6, null, true)`,
        [
          newContactStageId,
          `${testPrefix} new-contact`,
          nextPosition,
          aiStartStageId,
          `${testPrefix} ai-start`,
          nextPosition,
        ],
      );
      await pool.query(
        `update public.stage_move_rules
         set stage_id = case rule_key
           when 'new_contact' then $1::uuid
           when 'ai_start' then $2::uuid
         end
         where rule_key in ('new_contact', 'ai_start')`,
        [newContactStageId, aiStartStageId],
      );

      const conversation = await createConversation();
      await pool.query(
        'update public.contacts set stage_id = $2 where id = $1',
        [conversation.contactId, newContactStageId],
      );
      const messageId = await createInboundMessage(
        conversation.conversationId,
        { body: 'Oi, quero conhecer a loja.' },
      );
      const provider = scriptedProvider(
        finalResult(['Olá! Como posso ajudar?']),
      );
      const handler = createAiReplyHandler({ createProvider: () => provider });

      await expect(
        invokeReply(handler, makeJob(conversation.conversationId, messageId)),
      ).resolves.toBeUndefined();

      const { rows: contactState } = await pool.query<{
        assignee_kind: string;
        stage_id: string | null;
      }>(
        `select assignee_kind, stage_id
         from public.contacts
         where id = $1`,
        [conversation.contactId],
      );
      expect(contactState[0]).toEqual({
        assignee_kind: 'ai',
        stage_id: aiStartStageId,
      });
    } finally {
      for (const rule of originalStageMoveRules) {
        await pool.query(
          `update public.stage_move_rules
           set stage_id = $2
           where rule_key = $1`,
          [rule.rule_key, rule.stage_id],
        );
      }
    }
  });

  it('sends selected product photos and avoids duplicate sends after provider errors', async () => {
    const product = await createProductWithPhoto({ model: 'Photo' });
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'quero T84 Photo',
    });
    const provider = scriptedProvider(
      toolResult('send_product_photos', {
        model: 'T84 Photo',
        color: 'Branca',
        max: 1,
      }),
      new Error('scripted provider failure after photo send'),
    );
    const handler = createAiReplyHandler({ createProvider: () => provider });
    const job = makeJob(conversation.conversationId, messageId);

    await expect(invokeReply(handler, job)).resolves.toBeUndefined();
    const { rows: sentPhotos } = await pool.query<{ source_media_id: string }>(
      `select source_media_id
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'
         and source_media_id is not null`,
      [conversation.conversationId],
    );
    expect(sentPhotos).toEqual([{ source_media_id: product.mediaId }]);

    await expect(invokeReply(handler, job)).resolves.toBeUndefined();
    expect(provider.requests).toHaveLength(2);
    const { rows: duplicateCheck } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1 and source_media_id = $2`,
      [conversation.conversationId, product.mediaId],
    );
    expect(duplicateCheck[0]?.count).toBe(1);
  });

  it('persists reply slots on the contact and in ai_turns.output', async () => {
    const product = await createProductWithPhoto();
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Meu nome é Ana e sou de Goiânia. Quero o T84 ZTX azul para uso próprio.',
    });
    const provider = scriptedProvider(
      finalResult(['Obrigada, Ana.'], {
        name: 'Ana',
        city: 'Goiânia',
        model_interest: 'T84 ZTX',
        color: 'azul',
        in_goiania: true,
        purchase_type: 'own_use',
        payment_interest: ['pix', 'credit_card'],
        usage: 'work',
        daily_distance_km: 24,
      }),
    );
    const storeClosedAt = new Date('2026-12-14T03:00:00.000Z');
    await invokeReply(
      createAiReplyHandler({
        createProvider: () => provider,
        now: () => storeClosedAt,
      }),
      makeJob(conversation.conversationId, messageId),
    );

    const { rows: contact } = await pool.query<{
      name: string;
      city: string;
      model_interest_id: string;
      in_goiania: boolean;
      purchase_type: string;
      payment_interest: string[];
      color_interest: string;
      usage: string;
      daily_distance_km: number;
    }>(
      `select name, city, model_interest_id, in_goiania, purchase_type,
              payment_interest, color_interest, usage, daily_distance_km
       from public.contacts
       where id = $1`,
      [conversation.contactId],
    );
    expect(contact[0]).toEqual({
      name: 'Ana',
      city: 'Goiânia',
      model_interest_id: product.productId,
      in_goiania: true,
      purchase_type: 'own_use',
      payment_interest: ['pix', 'credit_card'],
      color_interest: 'azul',
      usage: 'work',
      daily_distance_km: 24,
    });

    const { rows: turns } = await pool.query<{
      output: {
        slots: Record<string, unknown>;
        violations: unknown[];
        messages: string[];
      };
    }>(
      `select output
       from public.ai_turns
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(turns).toHaveLength(1);
    expect(turns[0]?.output).toMatchObject({
      slots: {
        name: 'Ana',
        city: 'Goiânia',
        model_interest: 'T84 ZTX',
        color: 'azul',
        in_goiania: true,
        purchase_type: 'own_use',
        payment_interest: ['pix', 'credit_card'],
        usage: 'work',
        daily_distance_km: 24,
      },
      violations: [],
      messages: [
        'Obrigada, Ana.',
        'Nosso time te chama assim que a loja abrir.',
      ],
    });

    const { rows: activities } = await pool.query<{
      type: string;
      actor_kind: string;
    }>(
      `select type::text, actor_kind::text
       from public.activities
       where contact_id = $1 and type = 'field_changed'`,
      [conversation.contactId],
    );
    expect(activities.length).toBeGreaterThan(0);
    expect(activities.every(({ actor_kind }) => actor_kind === 'ai')).toBe(
      true,
    );
  });

  it('marks a complete no-message turn qualified without inserting messages', async () => {
    const product = await createProductWithPhoto({
      model: 'Silent Qualification',
    });
    const conversation = await createConversation();
    await pool.query(
      `update public.contacts
       set name = $2, city = $3
       where id = $1`,
      [conversation.contactId, 'Ana', 'Goiânia'],
    );
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Tenho interesse na T84 Silent Qualification.',
    });
    const { rows: settings } = await pool.query<{
      handoff_on_qualified: boolean;
    }>(
      `select handoff_on_qualified
       from public.ai_settings
       where id = 1`,
    );
    const originalHandoffOnQualified = settings[0]!.handoff_on_qualified;
    await pool.query(
      `update public.ai_settings
       set handoff_on_qualified = false
       where id = 1`,
    );

    try {
      const provider = scriptedProvider(
        finalResult([], { model_interest: 'T84 Silent Qualification' }),
      );
      await invokeReply(
        createAiReplyHandler({ createProvider: () => provider }),
        makeJob(conversation.conversationId, messageId),
      );

      expect(provider.requests).toHaveLength(1);
      const { rows: contacts } = await pool.query<{
        model_interest_id: string;
        system_kind: string | null;
      }>(
        `select contact.model_interest_id, stage.system_kind
         from public.contacts as contact
         left join public.pipeline_stages as stage
           on stage.id = contact.stage_id
         where contact.id = $1`,
        [conversation.contactId],
      );
      expect(contacts[0]).toEqual({
        model_interest_id: product.productId,
        system_kind: 'qualified',
      });

      const { rows: messages } = await pool.query<{ count: number }>(
        `select count(*)::integer as count
         from public.messages
         where conversation_id = $1
           and direction = 'out'
           and sender_kind = 'ai'`,
        [conversation.conversationId],
      );
      expect(messages[0]?.count).toBe(0);
    } finally {
      await pool.query(
        `update public.ai_settings
         set handoff_on_qualified = $1
         where id = 1`,
        [originalHandoffOnQualified],
      );
    }
  });

  it('retries recent pending media, then transcribes audio and sends ready images as data URLs', async () => {
    const conversation = await createConversation();
    const pendingId = await createInboundMessage(conversation.conversationId, {
      media: {
        type: 'audio',
        path: `${conversation.conversationId}/pending.ogg`,
        mime: 'audio/ogg',
        status: 'pending',
        size: 3,
        duration: 2,
      },
    });
    await pool.query(
      `insert into public.messages (
         conversation_id, channel_id, direction, sender_kind, type,
         body, status, client_id
       ) values ($1, $2, 'out', 'ai', 'text', 'Resposta A', 'sent', $3)`,
      [conversation.conversationId, channelId, randomUUID()],
    );
    const pendingProvider = scriptedProvider(finalResult(['não enviado']));
    await invokeReply(
      createAiReplyHandler({ createProvider: () => pendingProvider }),
      makeJob(conversation.conversationId, pendingId),
    );
    expect(pendingProvider.requests).toHaveLength(0);
    const { rows: mediaRetry } = await pool.query<{ idempotency_key: string }>(
      `select idempotency_key
       from public.jobs
       where type = 'ai.reply'
         and payload ->> 'conversationId' = $1
         and payload ->> 'mediaAttempt' = '1'`,
      [conversation.conversationId],
    );
    expect(mediaRetry).toHaveLength(1);
    expect(mediaRetry[0]?.idempotency_key).toMatch(/:media:1$/);
    await pool.query(
      `update public.messages
       set media_status = 'failed'
       where id = $1`,
      [pendingId],
    );

    const readyAudioId = await createInboundMessage(
      conversation.conversationId,
      {
        body: null,
        media: {
          type: 'audio',
          path: `${conversation.conversationId}/ready.ogg`,
          mime: 'audio/ogg',
          status: 'ready',
          size: 3,
          duration: 2,
        },
      },
    );
    const imageId = await createInboundMessage(conversation.conversationId, {
      media: {
        type: 'image',
        path: `${conversation.conversationId}/ready.png`,
        mime: 'image/png',
        status: 'ready',
        size: 3,
      },
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
    );
    try {
      const provider = scriptedProvider(finalResult(['Entendi.']));
      await invokeReply(
        createAiReplyHandler({ createProvider: () => provider }),
        makeJob(conversation.conversationId, imageId),
      );
      expect(provider.transcriptionRequests).toHaveLength(1);
      expect(provider.transcriptionRequests[0]?.mimeType).toBe('audio/ogg');
      expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
        'data:image/png;base64,AQID',
      );
      expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
        'Transcrição de teste',
      );

      const { rows: transcript } = await pool.query<{ transcript: string }>(
        'select transcript from public.messages where id = $1',
        [readyAudioId],
      );
      expect(transcript[0]?.transcript).toBe('Transcrição de teste');

      const { rows: usage } = await pool.query<{
        purpose: string;
        ai_turn_id: string;
      }>(
        `select purpose::text, ai_turn_id
         from public.ai_usage_events
         where conversation_id = $1
         order by created_at`,
        [conversation.conversationId],
      );
      expect(usage.map(({ purpose }) => purpose).sort()).toEqual([
        'reply',
        'transcription_auto',
      ]);
      expect(usage[0]?.ai_turn_id).toBe(usage[1]?.ai_turn_id);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('transcribes audio that arrived during an earlier AI turn', async () => {
    const conversation = await createConversation();
    const firstMessageId = await createInboundMessage(
      conversation.conversationId,
      { body: 'Mensagem A' },
    );
    let audioMessageId = '';
    const firstProvider: LlmProvider = {
      async chat(request: ChatRequest) {
        void request;
        audioMessageId = await createInboundMessage(
          conversation.conversationId,
          {
            media: {
              type: 'audio',
              path: `${conversation.conversationId}/during-turn.ogg`,
              mime: 'audio/ogg',
              status: 'ready',
              size: 3,
              duration: 2,
            },
          },
        );
        return finalResult(['Resposta A']);
      },
      async transcribe(request: TranscriptionRequest) {
        return fakeTranscription(request);
      },
    };

    await invokeReply(
      createAiReplyHandler({ createProvider: () => firstProvider }),
      makeJob(conversation.conversationId, firstMessageId, 'job-audio-a'),
    );
    const { rows: firstTurn } = await pool.query<{ error: string | null }>(
      `select error
       from public.ai_turns
       where conversation_id = $1
       order by created_at`,
      [conversation.conversationId],
    );
    expect(firstTurn).toEqual([{ error: 'superseded' }]);
    const { rows: firstReplies } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(firstReplies[0]?.count).toBe(0);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'Content-Type': 'audio/ogg' },
        }),
    );
    try {
      const provider = scriptedProvider(finalResult(['Resposta B']));
      await invokeReply(
        createAiReplyHandler({ createProvider: () => provider }),
        makeJob(conversation.conversationId, audioMessageId, 'job-audio-b'),
      );

      expect(provider.transcriptionRequests).toHaveLength(1);
      expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
        'Transcrição de teste',
      );
      const { rows: transcript } = await pool.query<{ transcript: string }>(
        'select transcript from public.messages where id = $1',
        [audioMessageId],
      );
      expect(transcript[0]?.transcript).toBe('Transcrição de teste');
      const { rows: replies } = await pool.query<{ body: string }>(
        `select body
         from public.messages
         where conversation_id = $1
           and direction = 'out'
           and sender_kind = 'ai'`,
        [conversation.conversationId],
      );
      expect(replies.map(({ body }) => body)).toEqual(['Resposta B']);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('continues with the audio placeholder when automatic transcription fails', async () => {
    const conversation = await createConversation();
    const audioId = await createInboundMessage(conversation.conversationId, {
      body: null,
      media: {
        type: 'audio',
        path: `${conversation.conversationId}/unavailable.ogg`,
        mime: 'audio/ogg',
        status: 'ready',
        size: 3,
        duration: 2,
      },
    });
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Storage unavailable.'));
    try {
      const provider = scriptedProvider(finalResult(['Entendi.']));
      await invokeReply(
        createAiReplyHandler({ createProvider: () => provider }),
        makeJob(conversation.conversationId, audioId),
      );

      expect(provider.transcriptionRequests).toHaveLength(0);
      expect(JSON.stringify(provider.requests[0]?.messages)).toContain(
        '[Áudio sem transcrição]',
      );
      const { rows: transcript } = await pool.query<{
        transcript: string | null;
      }>('select transcript from public.messages where id = $1', [audioId]);
      expect(transcript[0]?.transcript).toBeNull();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('records takeover as superseded without inserting replies', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Quero mais informações.',
    });
    const provider: LlmProvider = {
      async chat(_request: ChatRequest) {
        void _request;
        await pool.query(
          'update public.conversations set ai_paused = true where id = $1',
          [conversation.conversationId],
        );
        return finalResult(['Esta resposta deve ser descartada.']);
      },
      async transcribe(request: TranscriptionRequest) {
        return fakeTranscription(request);
      },
    };
    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, messageId),
    );

    const { rows: turn } = await pool.query<{ error: string }>(
      `select error
       from public.ai_turns
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(turn).toEqual([{ error: 'superseded' }]);
    const { rows: replies } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1 and direction = 'out' and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(replies[0]?.count).toBe(0);
  });

  it('blocks a lineup tool when the conversation is paused during generation', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId);
    const provider: LlmProvider = {
      async chat(request: ChatRequest) {
        void request;
        await pool.query(
          'update public.conversations set ai_paused = true where id = $1',
          [conversation.conversationId],
        );
        return toolResult('send_lineup', {});
      },
      async transcribe(request: TranscriptionRequest) {
        return fakeTranscription(request);
      },
    };

    await invokeReply(
      createAiReplyHandler({ createProvider: () => provider }),
      makeJob(conversation.conversationId, messageId),
    );

    const { rows: turns } = await pool.query<{ error: string }>(
      `select error
       from public.ai_turns
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(turns).toEqual([{ error: 'ai_not_allowed' }]);
    const { rows: photoMessages } = await pool.query<{ count: number }>(
      `select count(*)::integer as count
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'
         and type = 'image'`,
      [conversation.conversationId],
    );
    expect(photoMessages[0]?.count).toBe(0);
  });

  it('records other-city visit errors and hands off after successful visits', async () => {
    const { rows: settings } = await pool.query<{ visit_cities: string[] }>(
      'select visit_cities from public.ai_settings where id = 1',
    );
    const visitCity = settings[0]?.visit_cities[0] ?? 'Goiânia';
    const outsideCity = `${testPrefix} far away`;
    const outside = await createConversation({ city: outsideCity });
    const outsideMessage = await createInboundMessage(outside.conversationId, {
      body: 'Quero marcar uma visita.',
    });
    const otherCityProvider = scriptedProvider(
      toolResult('schedule_visit', {
        starts_at: new Date(Date.now() + 86_400_000).toISOString(),
        model: null,
        city: null,
        in_goiania: null,
      }),
      finalResult([]),
    );
    await invokeReply(
      createAiReplyHandler({ createProvider: () => otherCityProvider }),
      makeJob(outside.conversationId, outsideMessage),
    );
    const { rows: otherCityTurn } = await pool.query<{
      tool_calls: { result: { error?: string } }[];
    }>('select tool_calls from public.ai_turns where conversation_id = $1', [
      outside.conversationId,
    ]);
    expect(JSON.stringify(otherCityTurn[0]?.tool_calls)).toContain(
      'other_city',
    );

    const visitTime = await createVisitTime();
    const canComeToGoiania = await createConversation({
      city: outsideCity,
      inGoiania: true,
    });
    const canComeMessage = await createInboundMessage(
      canComeToGoiania.conversationId,
      { body: 'Posso ir até Goiânia e quero marcar uma visita.' },
    );
    const canComeProvider = scriptedProvider(
      toolResult('schedule_visit', {
        starts_at: visitTime.toISOString(),
        model: null,
        city: null,
        in_goiania: true,
      }),
      finalResult([]),
    );
    await invokeReply(
      createAiReplyHandler({ createProvider: () => canComeProvider }),
      makeJob(canComeToGoiania.conversationId, canComeMessage),
    );
    const { rows: canComeVisit } = await pool.query<{ status: string }>(
      `select status::text
       from public.visits
       where contact_id = $1`,
      [canComeToGoiania.contactId],
    );
    expect(canComeVisit).toEqual([{ status: 'scheduled' }]);

    const eligible = await createConversation({ city: visitCity });
    const visitMessage = await createInboundMessage(eligible.conversationId, {
      body: 'Quero marcar uma visita.',
    });
    const visitProvider = scriptedProvider(
      toolResult('schedule_visit', {
        starts_at: visitTime.toISOString(),
        model: null,
        city: null,
        in_goiania: null,
      }),
      finalResult([]),
    );
    await invokeReply(
      createAiReplyHandler({ createProvider: () => visitProvider }),
      makeJob(eligible.conversationId, visitMessage),
    );

    const { rows: visit } = await pool.query<{
      created_by_kind: string;
      status: string;
    }>(
      `select created_by_kind::text, status::text
       from public.visits
       where contact_id = $1`,
      [eligible.contactId],
    );
    expect(visit).toEqual([{ created_by_kind: 'ai', status: 'scheduled' }]);
    const { rows: handedOff } = await pool.query<{
      ai_paused: boolean;
      handoff_at: Date | null;
      system_kind: string | null;
    }>(
      `select conversation.ai_paused, contact.handoff_at, stage.system_kind
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       left join public.pipeline_stages as stage on stage.id = contact.stage_id
       where conversation.id = $1`,
      [eligible.conversationId],
    );
    expect(handedOff[0]?.ai_paused).toBe(true);
    expect(handedOff[0]?.handoff_at).not.toBeNull();
    expect(handedOff[0]?.system_kind).not.toBe('ai_handling');
  });

  it('hands off after a scheduled visit when the next provider round fails', async () => {
    const { rows: settings } = await pool.query<{ visit_cities: string[] }>(
      'select visit_cities from public.ai_settings where id = 1',
    );
    const visitCity = settings[0]?.visit_cities[0] ?? 'Goiânia';
    const conversation = await createConversation({ city: visitCity });
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Quero marcar uma visita.',
    });
    const runAt = new Date('2026-12-14T13:00:00.000Z');
    const agentInputs = await loadAgentInputs(pool, runAt);
    const handoffTimes = handoffNotificationTimes(
      runAt,
      agentInputs.config,
      false,
    );
    const closingMessage = handoffClosingMessage(
      'visit_scheduled',
      handoffTimes.notifyAt.getTime() === runAt.getTime(),
    );
    const visitTime = await createVisitTime();
    const provider = scriptedProvider(
      toolResult('schedule_visit', {
        starts_at: visitTime.toISOString(),
        model: null,
        city: null,
        in_goiania: null,
      }),
      new Error('provider failed after scheduling'),
    );

    await expect(
      invokeReply(
        createAiReplyHandler({
          createProvider: () => provider,
          now: () => runAt,
        }),
        makeJob(conversation.conversationId, messageId),
      ),
    ).resolves.toBeUndefined();

    const { rows: visit } = await pool.query<{ status: string }>(
      `select status::text
       from public.visits
       where contact_id = $1`,
      [conversation.contactId],
    );
    expect(visit).toEqual([{ status: 'scheduled' }]);
    const { rows: turn } = await pool.query<{ error: string }>(
      `select error
       from public.ai_turns
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(turn).toEqual([{ error: 'provider_error' }]);
    const { rows: handoff } = await pool.query<{
      ai_paused: boolean;
      handoff_at: Date | null;
    }>(
      `select conversation.ai_paused, contact.handoff_at
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       where conversation.id = $1`,
      [conversation.conversationId],
    );
    expect(handoff[0]?.ai_paused).toBe(true);
    expect(handoff[0]?.handoff_at).not.toBeNull();
    const { rows: aiMessages } = await pool.query<{
      body: string;
      client_id: string;
    }>(
      `select body, client_id
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(aiMessages).toEqual(
      closingMessage
        ? [
            {
              body: closingMessage,
              client_id: replyClientId(messageId, 'handoff'),
            },
          ]
        : [],
    );
  });

  it('processes an explicit handoff without moving the contact to ai_handling', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Quero falar com uma pessoa.',
    });
    const runAt = new Date('2026-12-14T13:00:00.000Z');
    const agentInputs = await loadAgentInputs(pool, runAt);
    const handoffTimes = handoffNotificationTimes(
      runAt,
      agentInputs.config,
      false,
    );
    const provider = scriptedProvider(
      toolResult('handoff', {
        reason: 'human_request',
        qualification_complete: false,
        question: null,
      }),
      finalResult([]),
    );
    await invokeReply(
      createAiReplyHandler({
        createProvider: () => provider,
        now: () => runAt,
      }),
      makeJob(conversation.conversationId, messageId),
    );

    const { rows } = await pool.query<{
      ai_paused: boolean;
      handoff_at: Date | null;
      handoff_alert_at: Date | null;
      handoff_question: string | null;
      handoff_reason: string | null;
      system_kind: string | null;
    }>(
      `select conversation.ai_paused, contact.handoff_at,
              contact.handoff_alert_at, contact.handoff_question,
              contact.handoff_reason, stage.system_kind
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       left join public.pipeline_stages as stage on stage.id = contact.stage_id
       where conversation.id = $1`,
      [conversation.conversationId],
    );
    expect(rows[0]?.ai_paused).toBe(true);
    expect(rows[0]?.handoff_at).not.toBeNull();
    expect(rows[0]?.handoff_alert_at).toEqual(handoffTimes.alertAt);
    expect(rows[0]?.handoff_question).toBeNull();
    expect(rows[0]?.handoff_reason).toBe('human_request');
    expect(rows[0]?.system_kind).not.toBe('ai_handling');

    const { rows: closingMessages } = await pool.query<{
      body: string;
      client_id: string;
      status: string;
    }>(
      `select body, client_id, status::text
       from public.messages
       where conversation_id = $1
         and sender_kind = 'ai'
         and direction = 'out'`,
      [conversation.conversationId],
    );
    expect(closingMessages).toHaveLength(1);
    expect(closingMessages[0]).toEqual(
      expect.objectContaining({
        body: expect.stringMatching(
          /^Um dos nossos vendedores (já te chama aqui\.|te chama assim que a loja abrir\.)$/,
        ),
        client_id: replyClientId(messageId, 'handoff'),
        status: 'queued',
      }),
    );
    const { rows: notifications } = await pool.query<{
      available_at: Date;
    }>(
      `select available_at
       from public.notifications
       where contact_id = $1
         and type = 'handoff'`,
      [conversation.contactId],
    );
    expect(notifications).toEqual([{ available_at: handoffTimes.notifyAt }]);
  });

  it('does not queue an AI reply for a disqualified handoff', async () => {
    const conversation = await createConversation();
    const messageId = await createInboundMessage(conversation.conversationId, {
      body: 'Este número não era para a loja.',
    });
    const runAt = new Date('2026-12-14T13:00:00.000Z');
    const provider = scriptedProvider(
      toolResult('handoff', {
        reason: 'wrong_number',
        qualification_complete: false,
        question: null,
      }),
      finalResult(['Sem problemas! Se mudar de ideia, é só chamar.']),
    );

    await invokeReply(
      createAiReplyHandler({
        createProvider: () => provider,
        now: () => runAt,
      }),
      makeJob(conversation.conversationId, messageId),
    );

    const { rows } = await pool.query<{
      ai_paused: boolean;
      handoff_alert_at: Date | null;
      handoff_reason: string | null;
      system_kind: string | null;
    }>(
      `select conversation.ai_paused, contact.handoff_alert_at,
              contact.handoff_reason, stage.system_kind
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       left join public.pipeline_stages as stage on stage.id = contact.stage_id
       where conversation.id = $1`,
      [conversation.conversationId],
    );
    expect(rows[0]).toEqual({
      ai_paused: true,
      handoff_alert_at: null,
      handoff_reason: 'wrong_number',
      system_kind: 'disqualified',
    });

    const { rows: aiMessages } = await pool.query<{
      body: string;
      status: string;
    }>(
      `select body, status::text
       from public.messages
       where conversation_id = $1
         and direction = 'out'
         and sender_kind = 'ai'`,
      [conversation.conversationId],
    );
    expect(aiMessages).toEqual([]);

    const { rows: reviewTasks } = await pool.query<{ id: string }>(
      `select id
       from public.tasks
       where contact_id = $1
         and title = 'Revisar contato desqualificado'`,
      [conversation.contactId],
    );
    expect(reviewTasks).toHaveLength(1);
    taskIds.push(...reviewTasks.map(({ id }) => id));
  });

  it('writes an AI draft to an unchanged open cadence task and records follow-up usage', async () => {
    const conversation = await createConversation();
    await createInboundMessage(conversation.conversationId, {
      body: 'Queria saber mais sobre o modelo.',
    });

    const runId = randomUUID();
    const taskId = randomUUID();
    const template = `Follow-up de integração ${randomUUID()}`;
    cadenceRunIds.push(runId);
    taskIds.push(taskId);

    await pool.query(
      `update public.ai_settings set enabled = true where id = 1`,
    );
    await pool.query(
      `update public.automation_messages
       set ai_written = true, template = $1
       where code = 'M9'::public.automation_code`,
      [template],
    );
    await pool.query(
      `insert into public.cadence_runs (
         id, contact_id, anchor_at, status, last_step, total_steps
       ) values ($1, $2, pg_catalog.now(), 'active', 0, 3)`,
      [runId, conversation.contactId],
    );
    await pool.query(
      `insert into public.tasks (
         id, title, type, contact_id, assignee_id, due_at,
         suggested_message, origin, cadence_run_id, dedupe_key
       ) values (
         $1, 'Follow-up 1 de 3', 'whatsapp', $2, $3, pg_catalog.now(),
         $4, 'cadence', $5, $6
       )`,
      [
        taskId,
        conversation.contactId,
        sellerId,
        template,
        runId,
        `cadence:${runId}:1`,
      ],
    );

    const provider = scriptedProvider({
      content: JSON.stringify({
        text: 'Ficou alguma dúvida sobre o modelo?',
      }),
      toolCalls: [],
      usage: { inputTokens: 15, cachedInputTokens: 0, outputTokens: 6 },
      model: config.AI_CHAT_MODEL!,
      latencyMs: 1,
    });
    const handler = createFollowUpDraftHandler({
      createProvider: () => provider,
    });
    await handler(
      {
        id: randomUUID(),
        type: 'ai.follow_up_draft',
        payload: { taskId },
        attempts: 1,
        max_attempts: 5,
      },
      { logger, pool, provider: null, config },
    );

    const { rows: tasks } = await pool.query<{ suggested_message: string }>(
      'select suggested_message from public.tasks where id = $1',
      [taskId],
    );
    expect(tasks[0]?.suggested_message).toBe(
      'Ficou alguma dúvida sobre o modelo?',
    );
    expect(provider.requests).toHaveLength(1);

    const { rows: usage } = await pool.query<{ purpose: string }>(
      `select purpose::text
       from public.ai_usage_events
       where conversation_id = $1`,
      [conversation.conversationId],
    );
    expect(usage).toEqual([{ purpose: 'follow_up' }]);
  });
});
