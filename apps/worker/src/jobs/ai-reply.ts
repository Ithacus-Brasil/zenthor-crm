import { createHash, randomUUID } from 'node:crypto';
import {
  AiNotAllowedError,
  GuardedLlm,
  aiMayAct,
  getAgentVersion,
  getAiModels,
  runAgentTurn,
} from '@zenthor/ai';
import type {
  AgentConfig,
  AiGuardState,
  LlmProvider,
  TurnResult,
} from '@zenthor/ai';
import {
  isWithinOpeningHours,
  nextOpeningTime,
  TIMEZONE,
  type Holiday,
  type OpeningHours,
} from '@zenthor/core';
import type { Logger } from 'pino';
import type { Pool, PoolClient } from 'pg';
import type { WorkerConfig } from '../config.js';
import { PgTurnRecorder, PgUsageRecorder } from '../ai/pg-recorder.js';
import { loadAgentInputs, loadConversationInputs } from '../ai/agent-data.js';
import { createAiProvider } from '../ai/provider.js';
import { createLiveEnvironment } from '../ai/live-environment.js';
import { AI_REPLY_MESSAGE_TYPES } from '../inbound/processor.js';
import { enqueueJob } from './enqueue.js';
import type { JobHandler } from './runner.js';
import { captureAiReplyFailure } from '../sentry.js';

type AiReplyPayload = {
  conversationId?: unknown;
  messageId?: unknown;
  lockAttempt?: unknown;
  mediaAttempt?: unknown;
};

type GuardRow = {
  enabled: boolean;
  ai_paused: boolean;
  inbox: 'sales' | 'other';
  assignee_kind: 'none' | 'ai' | 'user';
  opt_out: boolean;
  is_demo: boolean;
  contact_disqualified: boolean;
};

type AutoAudioRow = {
  id: string;
  media_path: string | null;
  media_mime: string | null;
  media_file_name: string | null;
  media_duration_s: number | string | null;
};

type AiReplyHandlerOptions = {
  createProvider?: (config: WorkerConfig) => LlmProvider | null;
  now?: () => Date;
};

const MAX_LOCK_ATTEMPTS = 6;
const MAX_MEDIA_ATTEMPTS = 18;
const RETRY_DELAY_MS = 5000;

function configuredOpeningHours(config: AgentConfig): OpeningHours {
  return config.openingHours.map((hours) => ({
    weekday: hours.weekday as OpeningHours[number]['weekday'],
    opensAt: hours.opens_at
      ? (hours.opens_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['opensAt']
        >)
      : null,
    closesAt: hours.closes_at
      ? (hours.closes_at.slice(0, 5) as NonNullable<
          OpeningHours[number]['closesAt']
        >)
      : null,
    closed: hours.closed,
  }));
}

export function handoffNotificationTimes(
  now: Date,
  config: AgentConfig,
  workshop: boolean,
): { notifyAt: Date; alertAt: Date | null } {
  let hours: OpeningHours;
  let holidays: Holiday[];
  let notifyAt: Date;
  try {
    hours = configuredOpeningHours(config);
    holidays = config.upcomingHolidays.map(({ date }) => ({
      date: date as Holiday['date'],
    }));
    const isOpen = isWithinOpeningHours(
      now,
      new Date(now.getTime() + 1),
      hours,
      holidays,
      TIMEZONE,
    );
    notifyAt = isOpen ? now : nextOpeningTime(now, hours, holidays, TIMEZONE);
  } catch {
    return { notifyAt: now, alertAt: null };
  }
  if (workshop) return { notifyAt, alertAt: null };

  try {
    const alertCandidate = new Date(
      notifyAt.getTime() + config.settings.handoff_alert_minutes * 60_000,
    );
    const alertAt = isWithinOpeningHours(
      alertCandidate,
      new Date(alertCandidate.getTime() + 1),
      hours,
      holidays,
      TIMEZONE,
    )
      ? alertCandidate
      : nextOpeningTime(alertCandidate, hours, holidays, TIMEZONE);

    return { notifyAt, alertAt };
  } catch {
    return { notifyAt, alertAt: null };
  }
}

export function replyClientId(messageId: string, label: string): string {
  const bytes = createHash('sha256')
    .update(`ai-reply:${messageId}:${label}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function attemptCount(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : 0;
}

function toGuardState(row: GuardRow | undefined): AiGuardState | null {
  if (!row) return null;
  return {
    aiEnabled: row.enabled,
    conversationAiPaused: row.ai_paused,
    inbox: row.inbox === 'other' ? 'others' : 'sales',
    assigneeKind: row.assignee_kind,
    optOut: row.opt_out,
    isDemo: row.is_demo,
    contactDisqualified: row.contact_disqualified,
  };
}

async function loadGuardState(
  pool: Pool,
  conversationId: string,
): Promise<AiGuardState | null> {
  const { rows } = await pool.query<GuardRow>(
    `select settings.enabled,
            conversation.ai_paused,
            conversation.inbox,
            contact.assignee_kind,
            contact.opt_out,
            contact.is_demo,
            exists (
              select 1
              from public.pipeline_stages as stage
              where stage.id = contact.stage_id
                and stage.system_kind = 'disqualified'
            ) as contact_disqualified
     from public.conversations as conversation
     join public.contacts as contact on contact.id = conversation.contact_id
     cross join public.ai_settings as settings
     where conversation.id = $1
       and settings.id = 1`,
    [conversationId],
  );
  return toGuardState(rows[0]);
}

async function loadInboundMessageState(
  pool: Pool | PoolClient,
  conversationId: string,
  messageId: string,
): Promise<{
  triggerDeleted: boolean;
  hasNewer: boolean;
  hasUnansweredInbound: boolean;
}> {
  const { rows } = await pool.query<{
    trigger_deleted: boolean;
    has_newer: boolean;
    has_unanswered_inbound: boolean;
  }>(
    `select target.deleted_at is not null as trigger_deleted,
            exists (
              select 1
              from public.messages as newer
              where newer.conversation_id = target.conversation_id
                and newer.seq > target.seq
                and newer.direction = 'in'
                and newer.deleted_at is null
                and not newer.imported
                and newer.type = any($3::public.message_type[])
            ) as has_newer,
            exists (
              select 1
              from public.messages as inbound
              where inbound.conversation_id = target.conversation_id
                and inbound.direction = 'in'
                and inbound.deleted_at is null
                and not inbound.imported
                and inbound.type = any($3::public.message_type[])
                and inbound.seq > coalesce(
                  (
                    select max(outbound.seq)
                    from public.messages as outbound
                    where outbound.conversation_id = target.conversation_id
                      and outbound.direction = 'out'
                      and outbound.sender_kind is distinct from 'system'
                  ),
                  0
                )
            ) as has_unanswered_inbound
     from public.messages as target
     where target.id = $2
       and target.conversation_id = $1`,
    [conversationId, messageId, [...AI_REPLY_MESSAGE_TYPES]],
  );
  return {
    triggerDeleted: rows[0]?.trigger_deleted === true,
    hasNewer: rows[0]?.has_newer === true,
    hasUnansweredInbound: rows[0]?.has_unanswered_inbound === true,
  };
}

async function hasReplyForMessage(
  pool: Pool,
  conversationId: string,
  messageId: string,
): Promise<boolean> {
  const { rows } = await pool.query<{ already_sent: boolean }>(
    `select exists (
       select 1
       from public.messages
     where conversation_id = $1
         and client_id in ($2::uuid, $3::uuid, $4::uuid)
     ) as already_sent`,
    [
      conversationId,
      replyClientId(messageId, 'reply:0'),
      replyClientId(messageId, 'tool:0'),
      replyClientId(messageId, 'handoff'),
    ],
  );
  return rows[0]?.already_sent === true;
}

async function hasRecentPendingMedia(
  pool: Pool,
  conversationId: string,
): Promise<boolean> {
  const { rows } = await pool.query<{ pending: boolean }>(
    `select exists (
       select 1
       from public.messages as inbound
       where inbound.conversation_id = $1
         and inbound.direction = 'in'
         and not inbound.imported
         and inbound.deleted_at is null
         and inbound.type in ('image', 'audio')
         and inbound.media_status = 'pending'
         and inbound.created_at >= pg_catalog.now() - interval '90 seconds'
     ) as pending`,
    [conversationId],
  );
  return rows[0]?.pending === true;
}

async function queueRetry(
  pool: Pool,
  conversationId: string,
  messageId: string,
  kind: 'locked' | 'media',
  attempt: number,
  extra: Pick<AiReplyPayload, 'lockAttempt' | 'mediaAttempt'>,
): Promise<void> {
  await enqueueJob(pool, {
    type: 'ai.reply',
    payload: { conversationId, messageId, ...extra },
    runAt: new Date(Date.now() + RETRY_DELAY_MS),
    idempotencyKey: `ai-reply:${messageId}:${kind}:${attempt}`,
  });
}

async function downloadAudio(
  mediaPath: string,
  config: WorkerConfig,
): Promise<Buffer> {
  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Supabase Storage credentials are not configured.');
  }
  const objectPath = mediaPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const url =
    `${config.SUPABASE_URL.replace(/\/+$/, '')}` +
    `/storage/v1/object/media/${objectPath}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: config.SUPABASE_SERVICE_ROLE_KEY,
    },
  });
  if (!response.ok) {
    throw new Error(`Storage audio download failed (${response.status}).`);
  }
  return Buffer.from(await response.arrayBuffer());
}

function audioFileName(mime: string, name: string | null): string {
  if (name?.trim()) return name.trim();
  const extension =
    mime.split(';', 1)[0]?.trim().toLowerCase() === 'audio/ogg'
      ? 'ogg'
      : mime.split(';', 1)[0]?.trim().toLowerCase() === 'audio/mp4'
        ? 'm4a'
        : mime.split(';', 1)[0]?.trim().toLowerCase() === 'audio/mpeg'
          ? 'mp3'
          : 'audio';
  return `audio.${extension}`;
}

async function transcribeRecentAudio({
  pool,
  conversationId,
  triggerMessageId,
  config,
  llm,
  model,
  aiTurnId,
  history,
  logger,
}: {
  pool: Pool;
  conversationId: string;
  triggerMessageId: string;
  config: WorkerConfig;
  llm: GuardedLlm;
  model: string;
  aiTurnId: string;
  history: Awaited<ReturnType<typeof loadConversationInputs>>['history'];
  logger: Logger;
}): Promise<void> {
  const { rows } = await pool.query<AutoAudioRow>(
    `select inbound.id, inbound.media_path, inbound.media_mime,
            inbound.media_file_name, inbound.media_duration_s
     from public.messages as inbound
     where inbound.conversation_id = $1
       and inbound.direction = 'in'
       and not inbound.imported
       and inbound.type = 'audio'
       and inbound.media_status = 'ready'
       and inbound.transcript is null
       and inbound.seq <= (
         select trigger.seq
         from public.messages as trigger
         where trigger.id = $2
           and trigger.conversation_id = $1
       )
       and inbound.id in (
         select recent.id
         from public.messages as recent
         where recent.conversation_id = $1
         order by recent.created_at desc, recent.seq desc
         limit 30
       )
       and inbound.created_at >=
           pg_catalog.now() - interval '24 hours'
     order by inbound.seq`,
    [conversationId, triggerMessageId],
  );

  for (const audio of rows) {
    try {
      if (!audio.media_path || !audio.media_mime) {
        throw new Error('Ready audio has no media path or MIME type.');
      }
      const bytes = await downloadAudio(audio.media_path, config);
      const result = await llm.transcribe(
        {
          purpose: 'transcription_auto',
          mode: 'live',
          conversationId,
          aiTurnId,
          userId: null,
          loadGuardState: () => loadGuardState(pool, conversationId),
        },
        {
          model,
          audio: bytes,
          fileName: audioFileName(audio.media_mime, audio.media_file_name),
          mimeType: audio.media_mime,
          durationSeconds:
            audio.media_duration_s === null
              ? null
              : Number(audio.media_duration_s),
        },
      );
      const transcript = result.text.trim();
      if (!transcript) continue;

      const { rows: updatedRows } = await pool.query<{ transcript: string }>(
        `update public.messages
         set transcript = $2
         where id = $1 and transcript is null
         returning transcript`,
        [audio.id, transcript],
      );
      const savedTranscript = updatedRows[0]?.transcript;
      if (savedTranscript) {
        const historyMessage = history.find(
          (message) => message.messageId === audio.id,
        );
        if (historyMessage) historyMessage.transcript = savedTranscript;
      }
    } catch (error) {
      if (error instanceof AiNotAllowedError) throw error;
      logger.error(
        { err: error, messageId: audio.id },
        'Automatic audio transcription failed',
      );
    }
  }
}

function emptyTurn(
  model: string,
  error: string,
  contact: TurnResult['contact'] = {
    name: null,
    nameFromProfile: false,
    status: 'lead',
    city: null,
    modelInterest: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  },
): TurnResult {
  return {
    messages: [],
    notes: [],
    plan: null,
    agentVersion: getAgentVersion(),
    toolCalls: [],
    handoff: null,
    qualificationComplete: false,
    handoffClosingMessageIndex: null,
    dropped: [],
    slots: null,
    contact,
    violations: [],
    usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 },
    model,
    latencyMs: 0,
    rounds: 1,
    error,
    systemPrompt: '',
    inputMessages: [],
  };
}

export async function markQualifiedContact(
  client: PoolClient,
  conversationId: string,
  result: Pick<TurnResult, 'handoff' | 'qualificationComplete'>,
): Promise<void> {
  if (!result.handoff && result.qualificationComplete) {
    await client.query('select public.ai_mark_qualified($1)', [conversationId]);
  }
}

async function recordTurn(
  recorder: PgTurnRecorder,
  result: TurnResult,
  aiTurnId: string,
  conversationId: string,
): Promise<void> {
  await recorder.record({
    ...result,
    id: aiTurnId,
    conversationId,
    testSessionId: null,
    mode: 'live',
  });
}

async function updateTurnError(
  pool: Pool,
  aiTurnId: string,
  error: string,
): Promise<void> {
  await pool.query('update public.ai_turns set error = $2 where id = $1', [
    aiTurnId,
    error,
  ]);
}

async function insertAgentStage(
  client: PoolClient,
  contactId: string,
): Promise<void> {
  await client.query(
    "select pg_catalog.set_config('app.actor_kind', 'ai', true)",
  );
  const { rows } = await client.query<{
    assignee_kind: string;
    new_contact_stage_id: string | null;
    stage_id: string | null;
    system_kind: string | null;
  }>(
    `select contact.assignee_kind,
            contact.stage_id,
            stage.system_kind,
            public.automatic_stage_id('new_contact') as new_contact_stage_id
     from public.contacts as contact
     left join public.pipeline_stages as stage on stage.id = contact.stage_id
     where contact.id = $1
     for update of contact`,
    [contactId],
  );
  const current = rows[0];
  if (!current) throw new Error('Contact was not found.');
  if (
    current.assignee_kind !== 'none' ||
    (current.stage_id !== null &&
      current.system_kind !== 'new_lead' &&
      current.stage_id !== current.new_contact_stage_id)
  ) {
    return;
  }

  const { rows: stageRows } = await client.query<{ id: string | null }>(
    "select public.automatic_stage_id('ai_start') as id",
  );
  const stageId = stageRows[0]?.id;
  if (!stageId) throw new Error('The active ai_handling stage is missing.');

  await client.query(
    `update public.contacts
     set assignee_kind = 'ai', stage_id = $2
     where id = $1`,
    [contactId, stageId],
  );
}

async function insertTurnMessages({
  pool,
  messageId,
  conversationId,
  contactId,
  channelId,
  result,
  config,
  now,
}: {
  pool: Pool;
  messageId: string;
  conversationId: string;
  contactId: string;
  channelId: string;
  result: TurnResult;
  config: AgentConfig;
  now: Date;
}): Promise<{ visible: boolean; superseded: boolean }> {
  const client = await pool.connect();
  let visible = false;
  try {
    await client.query('begin');
    const { rows: guardRows } = await client.query<GuardRow>(
      `select settings.enabled,
              conversation.ai_paused,
              conversation.inbox,
              contact.assignee_kind,
              contact.opt_out,
              exists (
                select 1
                from public.pipeline_stages as stage
                where stage.id = contact.stage_id
                  and stage.system_kind = 'disqualified'
              ) as contact_disqualified
       from public.conversations as conversation
       join public.contacts as contact on contact.id = conversation.contact_id
       cross join public.ai_settings as settings
       where conversation.id = $1
         and settings.id = 1
       for update of settings, conversation, contact`,
      [conversationId],
    );
    const transactionGuardState = toGuardState(guardRows[0]);
    const transactionDecision = transactionGuardState
      ? aiMayAct('reply', transactionGuardState)
      : { allowed: false };
    if (!transactionDecision.allowed) {
      await client.query('rollback');
      return { visible: false, superseded: true };
    }
    const inboundMessageState = await loadInboundMessageState(
      client,
      conversationId,
      messageId,
    );
    if (inboundMessageState.hasNewer) {
      await client.query('rollback');
      return { visible: false, superseded: true };
    }

    if (!result.handoff) await insertAgentStage(client, contactId);
    for (const [index, body] of result.messages.entries()) {
      await client.query(
        `insert into public.messages (
           conversation_id, channel_id, direction, sender_kind, type,
           body, status, client_id
         ) values ($1, $2, 'out', 'ai', 'text', $3, 'queued', $4)
         on conflict (client_id) do nothing`,
        [
          conversationId,
          channelId,
          body,
          replyClientId(
            messageId,
            index === result.handoffClosingMessageIndex
              ? 'handoff'
              : `reply:${index}`,
          ),
        ],
      );
    }

    if (result.handoff) {
      const { notifyAt, alertAt } = handoffNotificationTimes(
        now,
        config,
        result.handoff.reason === 'workshop',
      );
      await client.query(
        `select *
         from public.handoff_contact($1, $2, $3, $4, $5, $6)`,
        [
          conversationId,
          result.handoff.reason,
          result.handoff.qualificationComplete,
          result.handoff.question,
          notifyAt,
          alertAt,
        ],
      );
    }
    await markQualifiedContact(client, conversationId, result);
    await client.query('commit');
    visible = result.messages.length > 0;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      // The original transaction error is more useful.
    }
    throw error;
  } finally {
    client.release();
  }
  return { visible, superseded: false };
}

export function createAiReplyHandler({
  createProvider = createAiProvider,
  now = () => new Date(),
}: AiReplyHandlerOptions = {}): JobHandler {
  let warnedMissingKey = false;

  return async (job, { logger, pool, config }) => {
    if (!config?.OPENAI_API_KEY?.trim()) {
      if (!warnedMissingKey) {
        logger.warn(
          { jobType: 'ai.reply' },
          'AI reply skipped because OPENAI_API_KEY is not configured',
        );
        warnedMissingKey = true;
      }
      return;
    }
    const payload = job.payload as AiReplyPayload;
    const conversationId = payload.conversationId;
    const messageId = payload.messageId;
    if (
      typeof conversationId !== 'string' ||
      typeof messageId !== 'string' ||
      !conversationId ||
      !messageId
    ) {
      throw new Error('Invalid ai.reply payload.');
    }

    const provider = createProvider(config);
    if (!provider) {
      if (!warnedMissingKey) {
        logger.warn(
          { jobType: 'ai.reply' },
          'AI reply skipped because OPENAI_API_KEY is not configured',
        );
        warnedMissingKey = true;
      }
      return;
    }

    const lockKey = `ai:${conversationId}`;
    const lockClient = await pool.connect();
    let locked = false;
    let customerVisible = false;
    let aiTurnId: string | null = null;
    let turnRecorded = false;
    let turnResult: TurnResult | null = null;
    let chatModel = 'gpt-4.1-mini';

    try {
      const { rows: lockRows } = await lockClient.query<{ locked: boolean }>(
        'select pg_try_advisory_lock(hashtext($1)) as locked',
        [lockKey],
      );
      locked = lockRows[0]?.locked === true;
      if (!locked) {
        const attempt = attemptCount(payload.lockAttempt) + 1;
        if (attempt <= MAX_LOCK_ATTEMPTS) {
          await queueRetry(pool, conversationId, messageId, 'locked', attempt, {
            lockAttempt: attempt,
          });
        } else {
          logger.warn(
            { conversationId, messageId },
            'AI reply advisory lock retry limit reached',
          );
        }
        return;
      }

      if (await hasReplyForMessage(pool, conversationId, messageId)) {
        logger.debug(
          { conversationId, messageId },
          'Skipping AI reply job after its message was already sent',
        );
        return;
      }
      const inboundMessageState = await loadInboundMessageState(
        pool,
        conversationId,
        messageId,
      );
      if (
        inboundMessageState.triggerDeleted &&
        !inboundMessageState.hasUnansweredInbound
      ) {
        logger.debug(
          { conversationId, messageId },
          'Skipping AI reply job for deleted trigger message',
        );
        return;
      }
      if (inboundMessageState.hasNewer) {
        logger.debug(
          { conversationId, messageId },
          'Skipping stale AI reply job',
        );
        return;
      }

      const guardState = await loadGuardState(pool, conversationId);
      if (!guardState)
        throw new Error('Conversation guard state was not found.');
      const initialDecision = aiMayAct('reply', guardState);
      if (!initialDecision.allowed) {
        logger.debug(
          { conversationId, messageId, reason: initialDecision.reason },
          'AI reply skipped by guard',
        );
        return;
      }

      if (await hasRecentPendingMedia(pool, conversationId)) {
        const attempt = attemptCount(payload.mediaAttempt) + 1;
        if (attempt <= MAX_MEDIA_ATTEMPTS) {
          await queueRetry(pool, conversationId, messageId, 'media', attempt, {
            mediaAttempt: attempt,
          });
        } else {
          logger.warn(
            { conversationId, messageId },
            'AI reply media retry limit reached',
          );
        }
        return;
      }

      const runAt = now();
      const models = getAiModels({
        AI_CHAT_MODEL: config.AI_CHAT_MODEL,
        AI_TRANSCRIBE_MODEL: config.AI_TRANSCRIBE_MODEL,
      });
      chatModel = models.chatModel;
      aiTurnId = randomUUID();
      const agentInputs = await loadAgentInputs(pool, runAt);
      const fullConversationInputs = await loadConversationInputs(
        pool,
        conversationId,
        agentInputs.inventory,
        config,
      );
      const llm = new GuardedLlm(provider, new PgUsageRecorder(pool));

      try {
        await transcribeRecentAudio({
          pool,
          conversationId,
          triggerMessageId: messageId,
          config,
          llm,
          model: models.transcribeModel,
          aiTurnId,
          history: fullConversationInputs.history,
          logger,
        });
      } catch (error) {
        if (error instanceof AiNotAllowedError) {
          turnResult = emptyTurn(
            chatModel,
            'ai_not_allowed',
            fullConversationInputs.contact,
          );
          await recordTurn(
            new PgTurnRecorder(pool),
            turnResult,
            aiTurnId,
            conversationId,
          );
          turnRecorded = true;
          return;
        }
        throw error;
      }

      let toolMessageIndex = 0;
      const liveEnvironment = createLiveEnvironment({
        pool,
        conversationId,
        channelId: fullConversationInputs.channelId,
        contactId: fullConversationInputs.contactId,
        inventory: agentInputs.inventory,
        contact: fullConversationInputs.contact,
        nextToolClientId: () =>
          replyClientId(messageId, `tool:${toolMessageIndex++}`),
        checkGuard: async () => {
          const state = await loadGuardState(pool, conversationId);
          const decision = aiMayAct('reply', state);
          if (!decision.allowed) {
            throw new AiNotAllowedError(decision.reason);
          }
          return true;
        },
        onCustomerVisibleSend: () => {
          customerVisible = true;
        },
      });

      try {
        turnResult = await runAgentTurn({
          llm,
          ctx: {
            purpose: 'reply',
            mode: 'live',
            conversationId,
            aiTurnId,
            userId: null,
            loadGuardState: () => loadGuardState(pool, conversationId),
          },
          model: models.chatModel,
          config: agentInputs.config,
          contact: fullConversationInputs.contact,
          history: fullConversationInputs.history,
          previousTurns: fullConversationInputs.previousTurns,
          agentVersion: getAgentVersion(),
          env: liveEnvironment,
          now: runAt,
        });
      } catch (error) {
        if (error instanceof AiNotAllowedError) {
          turnResult = emptyTurn(
            chatModel,
            'ai_not_allowed',
            fullConversationInputs.contact,
          );
          await recordTurn(
            new PgTurnRecorder(pool),
            turnResult,
            aiTurnId,
            conversationId,
          );
          turnRecorded = true;
          return;
        }
        throw error;
      }

      if (turnResult.error) {
        if (!turnResult.handoff) {
          await recordTurn(
            new PgTurnRecorder(pool),
            turnResult,
            aiTurnId,
            conversationId,
          );
          turnRecorded = true;
          throw new Error(`AI agent turn failed: ${turnResult.error}`);
        }
        const closingMessage =
          turnResult.handoffClosingMessageIndex === null
            ? null
            : turnResult.messages[turnResult.handoffClosingMessageIndex];
        turnResult = {
          ...turnResult,
          messages: closingMessage ? [closingMessage] : [],
          handoffClosingMessageIndex: closingMessage ? 0 : null,
        };
      }

      const latestGuard = await loadGuardState(pool, conversationId);
      const latestDecision = aiMayAct('reply', latestGuard);
      if (!latestDecision.allowed) {
        turnResult = { ...turnResult, error: 'superseded' };
        await recordTurn(
          new PgTurnRecorder(pool),
          turnResult,
          aiTurnId,
          conversationId,
        );
        turnRecorded = true;
        return;
      }

      if (
        turnResult.messages.length === 0 &&
        !turnResult.handoff &&
        !turnResult.qualificationComplete
      ) {
        await recordTurn(
          new PgTurnRecorder(pool),
          turnResult,
          aiTurnId,
          conversationId,
        );
        turnRecorded = true;
        return;
      }

      await recordTurn(
        new PgTurnRecorder(pool),
        turnResult,
        aiTurnId,
        conversationId,
      );
      turnRecorded = true;

      try {
        const insertion = await insertTurnMessages({
          pool,
          messageId,
          conversationId,
          contactId: fullConversationInputs.contactId,
          channelId: fullConversationInputs.channelId,
          result: turnResult,
          config: agentInputs.config,
          now: runAt,
        });
        if (insertion.superseded) {
          await updateTurnError(pool, aiTurnId, 'superseded');
          return;
        }
        customerVisible = insertion.visible || customerVisible;
      } catch (error) {
        await updateTurnError(pool, aiTurnId, 'send_failed');
        throw error;
      }
    } catch (error) {
      if (aiTurnId && !turnRecorded) {
        turnResult = emptyTurn(
          chatModel,
          error instanceof AiNotAllowedError ? 'ai_not_allowed' : 'agent_error',
        );
        await recordTurn(
          new PgTurnRecorder(pool),
          turnResult,
          aiTurnId,
          conversationId,
        );
        turnRecorded = true;
      }
      if (customerVisible) {
        logger.error(
          { err: error, conversationId, messageId },
          'AI reply failed after a customer-visible message',
        );
        captureAiReplyFailure(
          error instanceof Error ? error : new Error(String(error)),
        );
        return;
      }
      if (error instanceof AiNotAllowedError) return;
      throw error;
    } finally {
      let releaseError: Error | undefined;
      if (locked) {
        try {
          await lockClient.query('select pg_advisory_unlock(hashtext($1))', [
            lockKey,
          ]);
        } catch (error) {
          releaseError =
            error instanceof Error
              ? error
              : new Error('Unable to release AI reply advisory lock.');
          logger.warn(
            { err: error, conversationId },
            'Unable to release AI reply advisory lock',
          );
        }
      }
      lockClient.release(releaseError);
    }
  };
}

export const handleAiReply = createAiReplyHandler();
