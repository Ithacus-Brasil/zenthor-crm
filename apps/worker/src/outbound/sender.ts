import { createHash } from 'node:crypto';
import { basename, extname } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import type { FatalConnectionHandler } from '../fatal-shutdown.js';
import type {
  ChannelProvider,
  OutboundContent,
  OutboundQuote,
} from '../channel/types.js';
import { NonRetryableError } from '../errors.js';
import { capturePermanentOutboundFailure } from '../sentry.js';
import {
  buildOutboundMediaContent,
  downloadPrivateInventoryMedia,
  downloadPrivateMedia,
  downloadPrivateSavedFile,
  uploadPrivateMedia,
} from './media.js';

export const OUTBOUND_RETRY_DELAYS_MS = [
  5_000, 30_000, 120_000, 600_000,
] as const;

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_STALE_SWEEP_INTERVAL_MS = 60_000;
const DEFAULT_MAX_CONCURRENT_CONVERSATIONS = 4;
const MIN_PACED_GAP_MS = 3_000;
const MAX_PACED_JITTER_MS = 1_500;
const GLOBAL_PACED_GAP_MS = 1_000;

export type ClaimedOutboundMessage = {
  id: string;
  conversation_id: string;
  sender_kind: string;
  type: string;
  body: string | null;
  caption: string | null;
  location: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  } | null;
  media_path: string | null;
  source_media_id: string | null;
  saved_file_id: string | null;
  media_file_name: string | null;
  media_mime: string | null;
  media_size: number | string | null;
  media_duration_s: number | string | null;
  quoted_message_id: string | null;
  attempts: number;
  provider_message_id: string | null;
};

type SendContext = {
  contact_id: string;
  wa_jid: string | null;
  phone_e164: string | null;
  opt_out: boolean;
  is_demo: boolean;
  quoted_provider_message_id: string | null;
  quoted_direction: string | null;
  quoted_body: string | null;
  quoted_caption: string | null;
  source_media_storage_path: string | null;
  source_media_mime: string | null;
  saved_file_storage_path: string | null;
  saved_file_mime: string | null;
  saved_file_name: string | null;
};

type ChangedAutomationVisitFailureReason =
  | 'disqualified_stage'
  | 'm6_removed'
  | 'visit_changed';

type ChangedAutomationVisitFailure = {
  scheduledMessageId: string;
  reason: ChangedAutomationVisitFailureReason;
};

export type OutboundSenderOptions = {
  pool: Pool;
  channelId: string;
  provider: ChannelProvider;
  logger: Logger;
  isConnected: () => boolean;
  onFatal: FatalConnectionHandler;
  now?: () => number;
  sleep?: (delayMs: number) => Promise<void>;
  random?: () => number;
  pollIntervalMs?: number;
  staleSweepIntervalMs?: number;
  maxConcurrentConversations?: number;
  retryDelaysMs?: readonly number[];
  supabaseUrl?: string;
  serviceRoleKey?: string;
};

export function providerMessageIdFor(messageId: string): string {
  return `3EB0${createHash('sha256')
    .update(messageId, 'utf8')
    .digest('hex')
    .slice(0, 20)
    .toUpperCase()}`;
}

export function typingDurationMs(text: string): number {
  return Math.min(8_000, Math.max(1_500, Array.from(text).length * 40));
}

export function retryDelayForAttempt(
  attempt: number,
  delays: readonly number[] = OUTBOUND_RETRY_DELAYS_MS,
): number | null {
  return delays[attempt - 1] ?? null;
}

export function pacedSendDelayMs(
  now: number,
  lastConversationSend: number | null,
  lastGlobalSend: number | null,
  jitterMs: number,
): number {
  const conversationDelay =
    lastConversationSend === null
      ? 0
      : Math.max(0, lastConversationSend + MIN_PACED_GAP_MS + jitterMs - now);
  const globalDelay =
    lastGlobalSend === null
      ? 0
      : Math.max(0, lastGlobalSend + GLOBAL_PACED_GAP_MS - now);
  return Math.max(conversationDelay, globalDelay);
}

export function resolveRecipientJid(
  waJid: string | null,
  phoneE164: string | null,
): string | null {
  const jid = waJid?.trim();
  if (jid) return jid;

  const digits = phoneE164?.replace(/\D/g, '');
  return digits ? `${digits}@s.whatsapp.net` : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outboundErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return 'send_failed';
}

function isPacedSender(senderKind: string): boolean {
  return senderKind === 'ai' || senderKind === 'automation';
}

function isSupportedSender(senderKind: string): boolean {
  return senderKind === 'user' || isPacedSender(senderKind);
}

export class OutboundSender {
  private readonly now: () => number;
  private readonly sleep: (delayMs: number) => Promise<void>;
  private readonly random: () => number;
  private readonly activeConversations = new Map<string, Promise<void>>();
  private readonly lastPacedByConversation = new Map<string, number>();
  private listenerClient: PoolClient | null = null;
  private listenerNotificationHandler:
    ((message: { channel?: string }) => void) | null = null;
  private listenerErrorHandler: ((error: Error) => void) | null = null;
  private listenerEndHandler: (() => void) | null = null;
  private listenerRetryTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private staleSweepTimer: NodeJS.Timeout | null = null;
  private drainPromise: Promise<void> | null = null;
  private stopPromise: Promise<void> | null = null;
  private wakePending = false;
  private started = false;
  private stopped = true;
  private aborted = false;
  private lastGlobalPacedAt: number | null = null;
  private pacingQueue: Promise<void> = Promise.resolve();

  constructor(private readonly options: OutboundSenderOptions) {
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((delayMs) =>
        new Promise((resolve) => {
          setTimeout(resolve, delayMs);
        }));
    this.random = options.random ?? Math.random;
  }

  async start(): Promise<void> {
    if (this.aborted || !this.options.isConnected()) return;
    if (this.stopPromise) await this.stopPromise;
    if (this.aborted || !this.options.isConnected()) return;
    if (this.started) {
      this.wake();
      return;
    }

    this.started = true;
    this.stopped = false;
    await this.connectListener();
    if (this.stopped || this.aborted) return;

    this.pollTimer = setInterval(
      () => this.wake(),
      this.options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
    );
    this.pollTimer.unref();
    this.staleSweepTimer = setInterval(
      () => void this.requeueStale(),
      this.options.staleSweepIntervalMs ?? DEFAULT_STALE_SWEEP_INTERVAL_MS,
    );
    this.staleSweepTimer.unref();

    await this.requeueStale();
    this.wake();
  }

  async stop(): Promise<void> {
    if (this.aborted) return;
    if (this.stopPromise) return this.stopPromise;
    this.stopped = true;
    this.started = false;
    this.clearTimers();

    this.stopPromise = (async () => {
      await this.closeListener();
      await this.drainPromise;
      await Promise.all(this.activeConversations.values());
    })().finally(() => {
      this.stopPromise = null;
    });
    return this.stopPromise;
  }

  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    this.stopped = true;
    this.started = false;
    this.clearTimers();

    const client = this.listenerClient;
    if (!client) return;
    this.detachListener(client);
    try {
      client.release(new Error('Worker abort after fatal connection loss'));
    } catch (error) {
      this.options.logger.warn(
        { err: error },
        'Unable to release outbound listener during fatal abort',
      );
    }
  }

  private clearTimers(): void {
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.staleSweepTimer) clearInterval(this.staleSweepTimer);
    this.listenerRetryTimer = null;
    this.pollTimer = null;
    this.staleSweepTimer = null;
  }

  private async connectListener(): Promise<void> {
    if (this.stopped || this.listenerClient) return;

    let client: PoolClient | null = null;
    try {
      client = await this.options.pool.connect();
      if (this.stopped) {
        client.release();
        return;
      }

      const listeningClient = client;
      const notificationHandler = (message: { channel?: string }) => {
        if (message.channel === 'outbound') this.wake();
      };
      const errorHandler = (error: Error) => {
        if (this.listenerClient !== listeningClient) return;
        this.failListener(listeningClient, error);
      };
      const endHandler = () => {
        if (this.listenerClient !== listeningClient) return;
        this.failListener(
          listeningClient,
          new Error('Outbound notification connection ended'),
        );
      };

      this.listenerClient = listeningClient;
      this.listenerNotificationHandler = notificationHandler;
      this.listenerErrorHandler = errorHandler;
      this.listenerEndHandler = endHandler;
      listeningClient.on('notification', notificationHandler);
      listeningClient.on('error', errorHandler);
      listeningClient.on('end', endHandler);
      await client.query('LISTEN outbound');
      if (this.stopped && this.listenerClient === client) {
        this.detachListener(client);
        client.release();
      }
    } catch (error) {
      if (client && this.listenerClient === client) {
        this.failListener(
          client,
          error instanceof Error ? error : new Error(String(error)),
        );
        return;
      }
      if (client) client.release();
      if (!this.stopped) {
        this.options.logger.warn(
          { err: error },
          'Unable to listen for outbound messages; polling continues',
        );
        this.scheduleListenerRetry();
      }
    }
  }

  private detachListener(client: PoolClient): void {
    if (this.listenerClient !== client) return;
    if (this.listenerNotificationHandler) {
      client.removeListener('notification', this.listenerNotificationHandler);
    }
    if (this.listenerErrorHandler) {
      client.removeListener('error', this.listenerErrorHandler);
    }
    if (this.listenerEndHandler) {
      client.removeListener('end', this.listenerEndHandler);
    }
    this.listenerClient = null;
    this.listenerNotificationHandler = null;
    this.listenerErrorHandler = null;
    this.listenerEndHandler = null;
  }

  private failListener(client: PoolClient, error: Error): void {
    if (this.listenerClient !== client) return;
    this.detachListener(client);
    try {
      client.release(error);
    } catch (releaseError) {
      this.options.logger.warn(
        { err: releaseError },
        'Unable to release failed outbound listener connection',
      );
    }
    void this.options
      .onFatal('outbound LISTEN connection', error)
      .catch((fatalError: unknown) => {
        this.options.logger.error(
          { err: fatalError },
          'Unable to run fatal worker shutdown',
        );
      });
  }

  private scheduleListenerRetry(): void {
    if (this.stopped || this.listenerRetryTimer) return;
    this.listenerRetryTimer = setTimeout(() => {
      this.listenerRetryTimer = null;
      void this.connectListener();
    }, this.options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
    this.listenerRetryTimer.unref();
  }

  private async closeListener(): Promise<void> {
    const client = this.listenerClient;
    if (!client) return;

    const teardownErrorHandler = (error: Error) => {
      this.options.logger.warn(
        { err: error },
        'Outbound listener error during teardown',
      );
    };
    client.on('error', teardownErrorHandler);
    this.detachListener(client);

    let releaseError: Error | boolean | undefined;
    try {
      await client.query('UNLISTEN outbound');
    } catch (error) {
      this.options.logger.warn(
        { err: error },
        'Unable to stop listening for outbound messages',
      );
      releaseError = true;
    } finally {
      this.releaseListener(client, releaseError);
      client.removeListener('error', teardownErrorHandler);
    }
  }

  private releaseListener(client: PoolClient, error?: Error | boolean): void {
    try {
      client.release(error);
    } catch (releaseError) {
      this.options.logger.warn(
        { err: releaseError },
        'Unable to release outbound listener connection',
      );
    }
  }

  private wake(): void {
    if (this.stopped || !this.options.isConnected()) return;
    if (this.drainPromise) {
      this.wakePending = true;
      return;
    }

    this.drainPromise = this.drain()
      .catch((error: unknown) => {
        this.options.logger.error({ err: error }, 'Outbound polling failed');
      })
      .finally(() => {
        this.drainPromise = null;
        if (this.wakePending && !this.stopped) {
          this.wakePending = false;
          this.wake();
        }
      });
  }

  private async drain(): Promise<void> {
    while (!this.stopped && this.options.isConnected()) {
      const available =
        (this.options.maxConcurrentConversations ??
          DEFAULT_MAX_CONCURRENT_CONVERSATIONS) - this.activeConversations.size;
      if (available <= 0) return;

      const { rows } = await this.options.pool.query<ClaimedOutboundMessage>(
        'select * from public.claim_outbound_messages($1, $2)',
        [this.options.channelId, available],
      );
      if (rows.length === 0) return;
      if (this.aborted) return;

      for (const message of rows) {
        const operation = this.processMessage(message)
          .catch((error: unknown) => {
            this.options.logger.error(
              { err: error, messageId: message.id },
              'Outbound message processing failed',
            );
          })
          .finally(() => {
            this.activeConversations.delete(message.conversation_id);
            if (!this.stopped) this.wake();
          });
        this.activeConversations.set(message.conversation_id, operation);
      }
    }
  }

  private async processMessage(message: ClaimedOutboundMessage): Promise<void> {
    const heartbeat = setInterval(
      () => void this.touchSendingMessage(message.id),
      30_000,
    );
    heartbeat.unref();
    try {
      const changedVisitFailure =
        await this.failChangedAutomationVisit(message);
      if (changedVisitFailure) {
        await this.failQueuedAutomationImageMessages(
          message.conversation_id,
          changedVisitFailure.scheduledMessageId,
          changedVisitFailure.reason,
        );
        return;
      }
      const context = await this.loadContext(message.id);
      if (context?.is_demo) {
        await this.recordFailure(
          message,
          'demo_contact',
          null,
          'demo_contact',
          new NonRetryableError('demo_contact'),
        );
        return;
      }
      const paced = isPacedSender(message.sender_kind);
      const recipient = resolveRecipientJid(
        context?.wa_jid ?? null,
        context?.phone_e164 ?? null,
      );
      const failure = this.validationFailure(message, context, recipient);
      if (failure) {
        await this.recordFailure(
          message,
          failure,
          null,
          failure,
          new Error(failure),
        );
        return;
      }

      const providerMessageId = message.provider_message_id;
      if (!providerMessageId) {
        await this.recordFailure(
          message,
          'missing_provider_message_id',
          null,
          'missing_provider_message_id',
          new Error('missing_provider_message_id'),
        );
        return;
      }
      if (!this.options.isConnected()) {
        throw new Error('WhatsApp is not connected.');
      }
      const content = await this.buildContent(message, context);
      const body = message.caption ?? message.body ?? '';
      const quoted = this.buildQuote(context, recipient!);

      if (paced) {
        await this.options.provider.sendPresence(recipient!, 'composing');
        try {
          await this.sleep(typingDurationMs(body));
        } finally {
          await this.options.provider.sendPresence(recipient!, 'paused');
        }
      }

      const sendOptions = {
        idempotencyKey: providerMessageId,
        ...(quoted ? { quoted } : {}),
      };
      let sent: Awaited<ReturnType<ChannelProvider['sendMessage']>>;
      if (paced) {
        let sendPromise: ReturnType<ChannelProvider['sendMessage']> | null =
          null;
        const shouldSend = await this.reservePacedSend(
          message.conversation_id,
          async () => {
            if (!this.options.isConnected()) {
              throw new Error('WhatsApp is not connected.');
            }
            if (
              context &&
              isPacedSender(message.sender_kind) &&
              (await this.isContactDisqualified(context.contact_id))
            ) {
              await this.recordFailure(
                message,
                'disqualified_stage',
                null,
                'disqualified_stage',
                new NonRetryableError('disqualified_stage'),
              );
              if (message.sender_kind === 'automation') {
                await this.options.pool.query(
                  `update public.scheduled_messages
                   set status = 'skipped'::public.scheduled_message_status,
                       skip_reason = 'disqualified_stage'
                   where message_id = $1
                     and status = 'sent'::public.scheduled_message_status`,
                  [message.id],
                );
              }
              return false;
            }
            if (context && (await this.isContactOptedOut(context.contact_id))) {
              await this.recordFailure(
                message,
                'opt_out',
                null,
                'opt_out',
                new Error('opt_out'),
              );
              return false;
            }
            if (
              message.sender_kind === 'ai' &&
              (await this.isSupersededAiMessage(message))
            ) {
              await this.recordFailure(
                message,
                'superseded',
                null,
                'superseded',
                new NonRetryableError('superseded'),
              );
              return false;
            }
            sendPromise = this.options.provider.sendMessage(
              recipient!,
              content,
              sendOptions,
            );
            return true;
          },
        );
        if (!shouldSend || !sendPromise) return;
        sent = await sendPromise;
      } else {
        if (!this.options.isConnected()) {
          throw new Error('WhatsApp is not connected.');
        }
        sent = await this.options.provider.sendMessage(
          recipient!,
          content,
          sendOptions,
        );
      }
      if (sent.providerMessageId !== providerMessageId) {
        throw new Error('Provider returned an unexpected message id.');
      }
      await this.options.pool.query('select public.complete_outbound($1)', [
        message.id,
      ]);
      this.options.logger.info(
        { messageId: message.id, providerMessageId },
        'Outbound message sent',
      );
    } catch (error) {
      const nonRetryable = error instanceof NonRetryableError;
      const delay = nonRetryable
        ? null
        : retryDelayForAttempt(message.attempts, this.options.retryDelaysMs);
      const retryAt =
        delay === null ? null : new Date(this.now() + delay).toISOString();
      await this.recordFailure(
        message,
        errorMessage(error),
        retryAt,
        retryAt === null
          ? nonRetryable
            ? error.message
            : outboundErrorCode(error)
          : undefined,
        error instanceof Error ? error : new Error(errorMessage(error)),
      );
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async failChangedAutomationVisit(
    message: ClaimedOutboundMessage,
  ): Promise<ChangedAutomationVisitFailure | null> {
    if (message.sender_kind !== 'automation') return null;

    const { rows } = await this.options.pool.query<{
      scheduled_message_id: string;
      code: string;
      visit_status: string | null;
      starts_at: Date | string | null;
      stage_system_kind: string | null;
    }>(
      `select
         scheduled.id as scheduled_message_id,
         scheduled.code::text as code,
         visit.status::text as visit_status,
         visit.starts_at,
         stage.system_kind::text as stage_system_kind
       from public.scheduled_messages as scheduled
       left join public.visits as visit
         on visit.id = scheduled.visit_id
       left join public.contacts as contact
         on contact.id = scheduled.contact_id
       left join public.pipeline_stages as stage
         on stage.id = contact.stage_id
       where scheduled.message_id = $1
       limit 1`,
      [message.id],
    );
    const scheduled = rows[0];
    if (!scheduled) return null;

    if (scheduled.stage_system_kind === 'disqualified') {
      await this.recordFailure(
        message,
        'disqualified_stage',
        null,
        'disqualified_stage',
        new NonRetryableError('disqualified_stage'),
      );
      await this.options.pool.query(
        `update public.scheduled_messages
         set status = 'skipped'::public.scheduled_message_status,
             skip_reason = 'disqualified_stage'
         where id = $1
           and message_id = $2`,
        [scheduled.scheduled_message_id, message.id],
      );
      return {
        scheduledMessageId: scheduled.scheduled_message_id,
        reason: 'disqualified_stage',
      };
    }

    if (scheduled.code === 'M6') {
      await this.recordFailure(
        message,
        'm6_removed',
        null,
        'm6_removed',
        new NonRetryableError('m6_removed'),
      );
      return {
        scheduledMessageId: scheduled.scheduled_message_id,
        reason: 'm6_removed',
      };
    }

    const startsAt =
      scheduled.starts_at === null ? null : new Date(scheduled.starts_at);
    if (
      scheduled.visit_status === 'scheduled' &&
      startsAt !== null &&
      startsAt.getTime() > this.now()
    ) {
      return null;
    }

    await this.recordFailure(
      message,
      'visit_changed',
      null,
      'visit_changed',
      new NonRetryableError('visit_changed'),
    );
    await this.options.pool.query(
      `update public.scheduled_messages
       set status = 'cancelled'::public.scheduled_message_status,
           skip_reason = 'visit_changed'
       where id = $1
         and message_id = $2`,
      [scheduled.scheduled_message_id, message.id],
    );
    return {
      scheduledMessageId: scheduled.scheduled_message_id,
      reason: 'visit_changed',
    };
  }

  private async failQueuedAutomationImageMessages(
    conversationId: string,
    scheduledMessageId: string,
    reason: ChangedAutomationVisitFailureReason,
  ): Promise<void> {
    await this.options.pool.query(
      `update public.messages as message
       set status = 'failed'::public.message_status,
           error = $3,
           next_attempt_at = null,
           updated_at = pg_catalog.now()
       where message.conversation_id = $1
         and message.client_id in (
           select md5($2::text || ':img:' || p::text)::uuid
           from generate_series(0, 4) as p
         )
         and message.sender_kind = 'automation'
         and message.type = 'image'
         and message.status = 'queued'`,
      [conversationId, scheduledMessageId, reason],
    );
  }

  private async touchSendingMessage(messageId: string): Promise<void> {
    try {
      await this.options.pool.query(
        `update public.messages
         set updated_at = pg_catalog.now()
         where id = $1 and status = 'sending'`,
        [messageId],
      );
    } catch (error) {
      this.options.logger.warn(
        { err: error, messageId },
        'Unable to refresh outbound send lease',
      );
    }
  }

  private async loadContext(messageId: string): Promise<SendContext | null> {
    const { rows } = await this.options.pool.query<SendContext>(
      `select
         contact.id as contact_id,
         contact.wa_jid,
         contact.phone_e164,
         contact.opt_out,
         contact.is_demo,
         quoted.provider_message_id as quoted_provider_message_id,
         quoted.direction::text as quoted_direction,
         quoted.body as quoted_body,
         quoted.caption as quoted_caption,
         source_media.storage_path as source_media_storage_path,
         source_media.mime as source_media_mime,
         saved_file.storage_path as saved_file_storage_path,
         saved_file.mime as saved_file_mime,
         saved_file.file_name as saved_file_name
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       join public.contacts as contact
         on contact.id = conversation.contact_id
       left join public.messages as quoted
         on quoted.id = message.quoted_message_id
        and quoted.conversation_id = message.conversation_id
       left join public.product_media as source_media
         on source_media.id = message.source_media_id
       left join public.saved_files as saved_file
         on saved_file.id = message.saved_file_id
       where message.id = $1`,
      [messageId],
    );
    return rows[0] ?? null;
  }

  private async isContactOptedOut(contactId: string): Promise<boolean> {
    const { rows } = await this.options.pool.query<{ opt_out: boolean }>(
      `select opt_out
       from public.contacts
       where id = $1`,
      [contactId],
    );
    return rows[0]?.opt_out === true;
  }

  private async isContactDisqualified(contactId: string): Promise<boolean> {
    const { rows } = await this.options.pool.query<{
      disqualified: boolean;
    }>(
      `select exists (
         select 1
         from public.contacts as contact
         join public.pipeline_stages as stage
           on stage.id = contact.stage_id
         where contact.id = $1
           and stage.system_kind = 'disqualified'::public.stage_system_kind
       ) as disqualified`,
      [contactId],
    );
    return rows[0]?.disqualified === true;
  }

  private async isSupersededAiMessage(
    message: ClaimedOutboundMessage,
  ): Promise<boolean> {
    const { rows } = await this.options.pool.query<{ superseded: boolean }>(
      `select
         exists (
           select 1
           from public.messages as target
           join public.conversations as conversation
             on conversation.id = target.conversation_id
           join public.activities as activity
             on activity.contact_id = conversation.contact_id
           where target.id = $1
             and target.conversation_id = $2
             and activity.type = 'ai_paused'::public.activity_type
             and activity.created_at > target.created_at
             and activity.payload ->> 'conversation_id' =
                 conversation.id::text
         )
         or exists (
           select 1
           from public.messages as target
           join public.messages as human
             on human.conversation_id = target.conversation_id
            and human.seq > target.seq
           where target.id = $1
             and target.conversation_id = $2
             and human.direction = 'out'
             and human.sender_kind = 'user'
             and not human.imported
         ) as superseded`,
      [message.id, message.conversation_id],
    );
    return rows[0]?.superseded === true;
  }

  private validationFailure(
    message: ClaimedOutboundMessage,
    context: SendContext | null,
    recipient: string | null,
  ): string | null {
    if (!isSupportedSender(message.sender_kind)) {
      return 'unsupported_sender';
    }
    if (isPacedSender(message.sender_kind) && context?.opt_out === true) {
      return 'opt_out';
    }
    if (
      !['text', 'image', 'video', 'document', 'audio', 'location'].includes(
        message.type,
      )
    ) {
      return 'unsupported_type';
    }
    if (message.type === 'location') {
      const location = message.location;
      if (
        !location ||
        !Number.isFinite(location.latitude) ||
        !Number.isFinite(location.longitude) ||
        location.latitude < -90 ||
        location.latitude > 90 ||
        location.longitude < -180 ||
        location.longitude > 180
      ) {
        return 'location_missing';
      }
    } else if (message.type !== 'text') {
      if (message.media_path !== null && !message.media_mime) {
        return 'missing_media';
      }
      if (
        message.media_path === null &&
        message.source_media_id !== null &&
        (!context?.source_media_storage_path || !context.source_media_mime)
      ) {
        return 'media_missing';
      }
      if (
        message.media_path === null &&
        message.saved_file_id !== null &&
        (!context?.saved_file_storage_path || !context.saved_file_mime)
      ) {
        return 'media_missing';
      }
      if (
        message.media_path === null &&
        message.source_media_id === null &&
        message.saved_file_id === null
      ) {
        return 'media_missing';
      }
    }
    if (!recipient) return 'no_recipient';
    return null;
  }

  private async buildContent(
    message: ClaimedOutboundMessage,
    context: SendContext | null,
  ): Promise<OutboundContent> {
    if (message.type === 'text') {
      return {
        type: 'text',
        text: message.body ?? message.caption ?? '',
      };
    }
    if (message.type === 'location') {
      const location = message.location;
      if (!location) throw new NonRetryableError('location_missing');
      return {
        type: 'location',
        latitude: location.latitude,
        longitude: location.longitude,
        ...(location.name ? { name: location.name } : {}),
        ...(location.address ? { address: location.address } : {}),
      };
    }
    if (
      message.type !== 'image' &&
      message.type !== 'video' &&
      message.type !== 'document' &&
      message.type !== 'audio'
    ) {
      throw new Error('unsupported_type');
    }
    const sourceMediaPath = context?.source_media_storage_path;
    const savedFilePath = context?.saved_file_storage_path;
    const mimeType =
      message.media_mime ??
      context?.source_media_mime ??
      context?.saved_file_mime;
    if (!mimeType) {
      throw new Error('missing_media');
    }
    if (!this.options.supabaseUrl || !this.options.serviceRoleKey) {
      throw new Error('media_storage_not_configured');
    }

    let mediaPath = message.media_path;
    let buffer: Buffer;

    if (mediaPath) {
      buffer = await downloadPrivateMedia({
        supabaseUrl: this.options.supabaseUrl,
        serviceRoleKey: this.options.serviceRoleKey,
        conversationId: message.conversation_id,
        mediaPath,
        mediaSize: message.media_size,
      });
    } else {
      let sourcePath: string;
      if (message.source_media_id && sourceMediaPath) {
        sourcePath = sourceMediaPath;
        buffer = await downloadPrivateInventoryMedia({
          supabaseUrl: this.options.supabaseUrl,
          serviceRoleKey: this.options.serviceRoleKey,
          storagePath: sourcePath,
          mediaSize: message.media_size,
        });
      } else if (message.saved_file_id && savedFilePath) {
        sourcePath = savedFilePath;
        buffer = await downloadPrivateSavedFile({
          supabaseUrl: this.options.supabaseUrl,
          serviceRoleKey: this.options.serviceRoleKey,
          storagePath: sourcePath,
          mediaSize: message.media_size,
        });
      } else {
        throw new Error('missing_media');
      }

      const extension = extname(sourcePath).slice(1).toLowerCase() || 'bin';
      mediaPath = `${message.conversation_id}/${message.id}.${extension}`;
      const mediaFileName =
        message.media_file_name?.trim() ||
        context?.saved_file_name?.trim() ||
        basename(sourcePath);

      await uploadPrivateMedia({
        supabaseUrl: this.options.supabaseUrl,
        serviceRoleKey: this.options.serviceRoleKey,
        conversationId: message.conversation_id,
        mediaPath,
        buffer,
        mimeType,
      });
      const { rows } = await this.options.pool.query<{
        media_path: string | null;
        media_size: number | string;
        media_file_name: string | null;
      }>(
        `update public.messages
         set
           media_path = coalesce(media_path, $2),
           media_size = $3,
           media_file_name = coalesce(
             nullif(pg_catalog.btrim(media_file_name), ''),
             $4
           )
         where id = $1
         returning media_path, media_size, media_file_name`,
        [message.id, mediaPath, buffer.length, mediaFileName],
      );
      const persistedMedia = rows[0];
      if (!persistedMedia?.media_path) {
        throw new Error('Unable to persist gallery media copy.');
      }
      mediaPath = persistedMedia.media_path;
      message.media_path = persistedMedia.media_path;
      message.media_size = persistedMedia.media_size;
      message.media_file_name = persistedMedia.media_file_name;
    }

    if (!mediaPath) {
      throw new Error('missing_media');
    }
    const parsedDuration = Number(message.media_duration_s);
    return buildOutboundMediaContent({
      type: message.type,
      buffer,
      mimeType,
      caption: message.caption,
      durationS: Number.isFinite(parsedDuration) ? parsedDuration : null,
      fileName:
        message.media_file_name?.trim() ||
        mediaPath.split('/').at(-1) ||
        'document',
    });
  }

  private buildQuote(
    context: SendContext | null,
    recipient: string,
  ): OutboundQuote | undefined {
    if (!context?.quoted_provider_message_id || !context.quoted_direction) {
      return undefined;
    }
    return {
      key: {
        remoteJid: recipient,
        fromMe: context.quoted_direction === 'out',
        id: context.quoted_provider_message_id,
      },
      message: {
        conversation: context.quoted_body ?? context.quoted_caption ?? '',
      },
    };
  }

  private async recordFailure(
    message: ClaimedOutboundMessage,
    error: string,
    retryAt: string | null,
    errorCode = 'provider_error',
    sentryError?: Error,
  ): Promise<void> {
    try {
      await this.options.pool.query(
        'select public.fail_outbound($1, $2, $3::timestamptz)',
        [message.id, error, retryAt],
      );
      if (retryAt === null) {
        capturePermanentOutboundFailure(
          sentryError ?? new Error(error),
          errorCode,
        );
      }
      this.options.logger.error(
        {
          messageId: message.id,
          attempt: message.attempts,
          retryAt,
          error,
        },
        'Outbound message failed',
      );
    } catch (failureError) {
      this.options.logger.error(
        { err: failureError, messageId: message.id, error },
        'Unable to record outbound message failure',
      );
    }
  }

  private async requeueStale(): Promise<void> {
    if (this.stopped || !this.options.isConnected()) return;
    try {
      const { rows } = await this.options.pool.query<{ requeued: number }>(
        'select public.requeue_stale_sending($1) as requeued',
        [this.options.channelId],
      );
      const requeued = rows[0]?.requeued ?? 0;
      if (requeued > 0) {
        this.options.logger.info(
          { channelId: this.options.channelId, requeued },
          'Requeued stale outbound messages',
        );
        this.wake();
      }
    } catch (error) {
      this.options.logger.error(
        { err: error, channelId: this.options.channelId },
        'Unable to requeue stale outbound messages',
      );
    }
  }

  private async reservePacedSend(
    conversationId: string,
    beforeSend: () => Promise<boolean>,
  ): Promise<boolean> {
    let release!: () => void;
    const previous = this.pacingQueue;
    this.pacingQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    try {
      const now = this.now();
      const lastConversationSend =
        this.lastPacedByConversation.get(conversationId);
      const jitterMs =
        lastConversationSend === undefined
          ? 0
          : Math.max(
              0,
              Math.min(
                MAX_PACED_JITTER_MS,
                Math.floor(this.random() * (MAX_PACED_JITTER_MS + 1)),
              ),
            );
      const delay = pacedSendDelayMs(
        now,
        lastConversationSend ?? null,
        this.lastGlobalPacedAt,
        jitterMs,
      );
      if (delay > 0) await this.sleep(delay);

      if (!(await beforeSend())) return false;

      const sentAt = this.now();
      this.lastPacedByConversation.set(conversationId, sentAt);
      this.lastGlobalPacedAt = sentAt;
      return true;
    } finally {
      release();
    }
  }
}
