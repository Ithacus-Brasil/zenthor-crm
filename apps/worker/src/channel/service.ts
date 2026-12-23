import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import type { WorkerConfig } from '../config.js';
import type { FatalConnectionHandler } from '../fatal-shutdown.js';
import { InboundProcessor } from '../inbound/processor.js';
import { OutboundSender } from '../outbound/sender.js';
import { FakeChannelProvider } from './fake-provider.js';
import { createChannelProvider } from './provider.js';
import type {
  ChannelAccountType,
  ChannelProvider,
  ConnectionState,
  HistoryBatch,
  InboundMessage,
  InboundMessageEdit,
  PresenceUpdate,
} from './types.js';

type ChannelRow = {
  id: string;
  status: ConnectionState;
  last_connected_at: Date | string | null;
};

type ChannelCommandRow = {
  id: string;
  command: 'connect' | 'reconnect' | 'logout';
};

export type ChannelServiceOptions = {
  pool: Pool;
  providerType: WorkerConfig['CHANNEL_PROVIDER'];
  channelId?: string;
  waVersion?: WorkerConfig['WA_VERSION'];
  waSyncFullHistory?: WorkerConfig['WA_SYNC_FULL_HISTORY'];
  supabaseUrl?: WorkerConfig['SUPABASE_URL'];
  serviceRoleKey?: WorkerConfig['SUPABASE_SERVICE_ROLE_KEY'];
  aiDebounceMs?: WorkerConfig['AI_DEBOUNCE_MS'];
  fakeConnectDelayMs: number;
  pollIntervalMs?: number;
  logger: Logger;
  onFatal: FatalConnectionHandler;
};

export class ChannelService {
  private channelId: string | null = null;
  private provider: ChannelProvider | null = null;
  private inboundProcessor: InboundProcessor | null = null;
  private outboundSender: OutboundSender | null = null;
  private listenerClient: PoolClient | null = null;
  private listenerNotificationHandler: (() => void) | null = null;
  private listenerErrorHandler: ((error: Error) => void) | null = null;
  private listenerEndHandler: (() => void) | null = null;
  private listenerRetryTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private recoveryTimer: NodeJS.Timeout | null = null;
  private commandPromise: Promise<void> | null = null;
  private persistencePromise: Promise<void> = Promise.resolve();
  private stopPromise: Promise<void> | null = null;
  private abortPromise: Promise<void> | null = null;
  private started = false;
  private stopped = false;
  private aborted = false;
  private lastStatus: ConnectionState = 'disconnected';

  constructor(private readonly options: ChannelServiceOptions) {}

  getStatus(): ConnectionState | null {
    return this.channelId ? this.lastStatus : null;
  }

  getProvider(): ChannelProvider | null {
    return this.provider;
  }

  getDevProviderEdits() {
    if (!(this.provider instanceof FakeChannelProvider)) return null;
    return this.provider.editedMessages.slice(-100);
  }

  async flushInbound(): Promise<void> {
    await this.inboundProcessor?.flush();
  }

  simulateInbound(message: InboundMessage, mediaBuffer?: Buffer): boolean {
    if (
      this.options.providerType !== 'fake' ||
      !(this.provider instanceof FakeChannelProvider)
    ) {
      return false;
    }
    if (mediaBuffer && message.media) {
      this.provider.setDownloadBuffer(mediaBuffer, message.media.ref);
    }
    this.provider.simulateInbound(message);
    return true;
  }

  simulateInboundEdit(edit: InboundMessageEdit): boolean {
    if (
      this.options.providerType !== 'fake' ||
      !(this.provider instanceof FakeChannelProvider)
    ) {
      return false;
    }
    this.provider.simulateMessageEdit(edit);
    return true;
  }

  simulateHistory(batch: HistoryBatch): boolean {
    if (
      this.options.providerType !== 'fake' ||
      !(this.provider instanceof FakeChannelProvider)
    ) {
      return false;
    }
    this.provider.simulateHistory(batch);
    return true;
  }

  simulatePresence(update: PresenceUpdate): boolean {
    if (
      this.options.providerType !== 'fake' ||
      !(this.provider instanceof FakeChannelProvider)
    ) {
      return false;
    }
    this.provider.simulatePresence(update);
    return true;
  }

  async start(): Promise<void> {
    if (this.started || this.stopped) return;
    this.started = true;

    const channel = await this.loadChannel();
    if (this.stopped) return;
    this.channelId = channel.id;
    this.lastStatus = channel.status;
    this.inboundProcessor = new InboundProcessor({
      pool: this.options.pool,
      channelId: channel.id,
      logger: this.options.logger,
      aiDebounceMs: this.options.aiDebounceMs,
    });
    this.provider = createChannelProvider(
      this.options.providerType,
      this.options.pool,
      channel.id,
      this.options.logger,
      this.options.fakeConnectDelayMs,
      this.options.providerType === 'fake' &&
        channel.status !== 'logged_out' &&
        channel.last_connected_at !== null,
      this.options.waVersion,
      this.options.waSyncFullHistory,
    );
    this.attachProviderEvents(this.provider);

    await this.options.pool.query(
      `update public.channel_commands
       set
         status = 'failed',
         error = 'interrompido',
         processed_at = pg_catalog.now()
       where channel_id = $1
         and status = 'processing'`,
      [channel.id],
    );
    if (this.stopped) return;

    await this.startListener();
    if (this.stopped) return;
    this.pollTimer = setInterval(
      () => void this.processCommands(),
      this.options.pollIntervalMs ?? 5000,
    );
    this.pollTimer.unref();

    if (
      channel.status === 'connected' ||
      (channel.status !== 'logged_out' && channel.last_connected_at !== null)
    ) {
      this.scheduleRecoveryTimeout();
    }

    if (await this.provider.isRegistered()) {
      if (!this.stopped) await this.provider.connect();
    } else if (channel.status !== 'logged_out') {
      this.persistStatus('disconnected');
    }

    if (!this.stopped) void this.processCommands();
  }

  async stop(options: { deferStatusWrite?: boolean } = {}): Promise<void> {
    if (this.abortPromise) return this.abortPromise;
    if (this.stopPromise) return this.stopPromise;
    this.stopped = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    this.pollTimer = null;
    this.recoveryTimer = null;
    this.listenerRetryTimer = null;

    this.stopPromise = (async () => {
      await this.outboundSender?.stop();
      const pendingCommand = this.commandPromise;
      await this.provider?.disconnect();
      if (pendingCommand) {
        await pendingCommand;
        await this.provider?.disconnect();
      }
      if (this.aborted) return;
      await this.inboundProcessor?.flush();
      await this.closeListener();
      await this.persistencePromise;
      if (!options.deferStatusWrite) await this.persistStoppedStatus();
    })();
    return this.stopPromise;
  }

  async persistStoppedStatus(): Promise<void> {
    if (
      !this.stopped ||
      this.aborted ||
      !this.channelId ||
      this.lastStatus === 'logged_out'
    ) {
      return;
    }
    this.lastStatus = 'disconnected';
    await this.persistChannelStatus('disconnected', null, null);
  }

  async abort(
    options: {
      flushInbound?: boolean;
      flushTimeoutMs?: number;
    } = {},
  ): Promise<void> {
    if (this.abortPromise) return this.abortPromise;
    this.aborted = true;
    this.stopped = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    this.pollTimer = null;
    this.recoveryTimer = null;
    this.listenerRetryTimer = null;

    const processor = this.inboundProcessor;
    this.outboundSender?.abort();

    this.abortPromise = (async () => {
      const disconnectPromise =
        this.provider?.disconnect().catch((error: unknown) => {
          this.options.logger.warn(
            { err: error },
            'Unable to close WhatsApp provider during fatal abort',
          );
        }) ?? Promise.resolve();

      try {
        if (options.flushInbound) {
          const flushCompleted = processor
            ? await processor.flushOnce(options.flushTimeoutMs ?? 5000)
            : true;
          const droppedInboundEvents = processor?.abort() ?? 0;
          this.options.logger.warn(
            { droppedInboundEvents, flushCompleted },
            'Finished bounded inbound flush during fatal channel abort',
          );
        } else {
          const droppedInboundEvents = processor?.abort() ?? 0;
          this.options.logger.warn(
            { droppedInboundEvents },
            'Aborting WhatsApp channel without draining inbound events',
          );
        }
      } catch (error) {
        this.options.logger.warn(
          { err: error },
          'Unable to flush inbound events during fatal channel abort',
        );
      } finally {
        processor?.abort();
        this.inboundProcessor = null;
      }

      try {
        await disconnectPromise;
      } finally {
        this.closeListenerWithoutUnlisten();
      }
    })();
    return this.abortPromise;
  }

  private async loadChannel(): Promise<ChannelRow> {
    const query = this.options.channelId
      ? await this.options.pool.query<ChannelRow>(
          `select id, status::text as status, last_connected_at
           from public.channels
           where id = $1`,
          [this.options.channelId],
        )
      : await this.options.pool.query<ChannelRow>(
          `select id, status::text as status, last_connected_at
           from public.channels
           order by created_at, id
           limit 1`,
        );
    const channel = query.rows[0];
    if (!channel) throw new Error('No WhatsApp channel is configured.');
    return channel;
  }

  private attachProviderEvents(provider: ChannelProvider): void {
    provider.on('message', (message) => {
      const processor = this.inboundProcessor;
      if (!processor) return;
      void processor
        .handle(message)
        .then(() => {
          if (!message.fromMe) {
            return this.clearTypingForRecordedInbound(
              message.chatJid,
              message.providerMessageId,
            );
          }
        })
        .catch((error: unknown) => {
          this.options.logger.error(
            { err: error, channelId: this.channelId },
            'Unable to clear contact typing state after inbound message',
          );
        });
    });
    provider.on('presence', (update) => {
      if (this.stopped || !this.channelId) return;
      void this.persistContactTyping(update).catch((error: unknown) => {
        this.options.logger.warn(
          { err: error, channelId: this.channelId },
          'Unable to persist WhatsApp contact presence',
        );
      });
    });
    provider.on('status-update', (update) => {
      if (!this.inboundProcessor) return;
      void this.inboundProcessor.handleStatusUpdate(update);
    });
    provider.on('message-edit', (edit) => {
      if (!this.inboundProcessor) return;
      void this.inboundProcessor.handleEdit(edit);
    });
    provider.on('message-revoke', (revoke) => {
      if (!this.inboundProcessor) return;
      void this.inboundProcessor.handleRevoke(revoke);
    });
    provider.on('history', (batch) => {
      this.persistHistoryProgress(batch);
      if (!this.inboundProcessor) return;
      void this.inboundProcessor.handleHistory(batch);
    });
    provider.on('qr', (qr) => {
      if (this.stopped || !this.channelId) return;
      this.enqueuePersistence(async () => {
        await this.options.pool.query(
          `update public.channels
           set
             status = 'qr_pending',
             qr_code = $2,
             qr_expires_at = pg_catalog.now() + interval '60 seconds',
             updated_at = pg_catalog.now()
           where id = $1`,
          [this.channelId, qr],
        );
      });
    });
    provider.on('connection', (status) => {
      if (this.stopped) return;
      const wasConnected = this.lastStatus === 'connected';
      this.lastStatus = status;
      if (status === 'connected') {
        if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
        this.recoveryTimer = null;
        this.startOutboundSender();
      } else if (wasConnected && status !== 'logged_out') {
        this.scheduleRecoveryTimeout();
      }
      if (status !== 'connected') this.stopOutboundSender();
      this.persistStatus(status);
    });
    provider.on('error', (error) => {
      if (this.stopped || !this.channelId) return;
      this.options.logger.error(
        { channelId: this.channelId, error },
        'WhatsApp channel error',
      );
      this.persistError(error);
    });
  }

  private async persistContactTyping(update: PresenceUpdate): Promise<void> {
    if (!this.channelId) return;
    await this.options.pool.query(
      `update public.conversations as conversation
       set contact_typing_at = case
         when $3 = 'composing' then pg_catalog.now()
         else null
       end
       from public.contacts as contact
       where conversation.contact_id = contact.id
         and conversation.channel_id = $1
         and contact.wa_jid = $2
         and (
           (
             $3 = 'composing'
             and (
               conversation.contact_typing_at is null
               or conversation.contact_typing_at
                 < pg_catalog.now() - interval '5 seconds'
             )
           )
           or (
             $3 = 'paused'
             and conversation.contact_typing_at is not null
           )
         )`,
      [this.channelId, update.chatId, update.state],
    );
  }

  private async clearTypingForRecordedInbound(
    chatId: string,
    providerMessageId: string,
  ): Promise<void> {
    if (!this.channelId) return;
    await this.options.pool.query(
      `update public.conversations as conversation
       set contact_typing_at = null
       from public.contacts as contact
       where conversation.contact_id = contact.id
         and conversation.channel_id = $1
         and contact.wa_jid = $2
         and conversation.contact_typing_at is not null
         and exists (
           select 1
           from public.messages as message
           where message.conversation_id = conversation.id
             and message.provider_message_id = $3
             and message.direction = 'in'
         )`,
      [this.channelId, chatId, providerMessageId],
    );
  }

  private startOutboundSender(): void {
    if (
      this.stopped ||
      this.lastStatus !== 'connected' ||
      !this.channelId ||
      !this.provider
    ) {
      return;
    }
    this.outboundSender ??= new OutboundSender({
      pool: this.options.pool,
      channelId: this.channelId,
      provider: this.provider,
      logger: this.options.logger,
      supabaseUrl: this.options.supabaseUrl,
      serviceRoleKey: this.options.serviceRoleKey,
      isConnected: () =>
        this.lastStatus === 'connected' &&
        this.provider?.getStatus() === 'connected',
      onFatal: this.options.onFatal,
    });
    void this.outboundSender.start().catch((error: unknown) => {
      this.options.logger.error(
        { err: error, channelId: this.channelId },
        'Unable to start outbound sender',
      );
    });
  }

  private stopOutboundSender(): void {
    if (!this.outboundSender) return;
    void this.outboundSender.stop().catch((error: unknown) => {
      this.options.logger.error(
        { err: error, channelId: this.channelId },
        'Unable to stop outbound sender',
      );
    });
  }

  private persistStatus(status: ConnectionState): void {
    if (this.stopped || !this.channelId || !this.provider) return;
    this.lastStatus = status;
    const phone =
      status === 'connected' ? this.provider.getPhoneNumber() : null;
    const accountType =
      status === 'connected' ? this.provider.getAccountType() : null;
    this.enqueuePersistence(async () => {
      await this.persistChannelStatus(status, phone, accountType);
    });
  }

  private async persistChannelStatus(
    status: ConnectionState,
    phone: string | null,
    accountType: ChannelAccountType | null,
  ): Promise<void> {
    const channelId = this.channelId;
    if (!channelId) return;
    await this.options.pool.query(
      `with previous as materialized (
         select
           channel.status::text as previous_status,
           (
             select connection_event.kind
             from public.channel_connection_events as connection_event
             where connection_event.channel_id = channel.id
               and connection_event.kind in (
                 'connected',
                 'reconnected',
                 'logged_out'
               )
             order by
               connection_event.created_at desc,
               connection_event.id desc
             limit 1
           ) as previous_event_kind
         from public.channels as channel
         where channel.id = $1
         for update
       ),
       updated as (
         update public.channels as channel
         set
           status = $2::public.channel_status,
           qr_code = case when $2 = 'qr_pending' then qr_code else null end,
           qr_expires_at = case
             when $2 = 'qr_pending' then qr_expires_at
             else null
           end,
           last_connected_at = case
             when $2 = 'connected' then pg_catalog.now()
             else last_connected_at
           end,
           phone_e164 = case
             when $2 = 'logged_out' then null
             when $2 = 'connected' and $3::text is not null then $3::text
             else phone_e164
           end,
           account_type = case
             when $2::text in ('connected', 'logged_out') then $4::text
             else account_type
           end,
           history_sync_progress = case
             when $2 = 'logged_out' then null
             else history_sync_progress
           end,
           history_sync_started_at = case
             when $2 = 'logged_out' then null
             else history_sync_started_at
           end,
           history_sync_completed_at = case
             when $2 = 'logged_out' then null
             else history_sync_completed_at
           end,
           last_error = case
             when $2 = 'connected' then null
             else last_error
           end,
           updated_at = pg_catalog.now()
         from previous
         where channel.id = $1
         returning
           channel.id,
           previous.previous_status,
           previous.previous_event_kind
       )
       insert into public.channel_connection_events (channel_id, kind)
       select
         updated.id,
         case
           when $2::text = 'connected'
             and updated.previous_event_kind in ('connected', 'reconnected')
             and updated.previous_status <> 'qr_pending'
             then 'reconnected'
           when $2::text = 'connected' then 'connected'
           when $2::text = 'disconnected' then 'disconnected'
           else 'logged_out'
         end
       from updated
       where updated.previous_status is distinct from $2::text
         and $2::text in ('connected', 'disconnected', 'logged_out')`,
      [channelId, status, phone, accountType],
    );
  }

  private persistHistoryProgress(batch: HistoryBatch): void {
    if (this.stopped || !this.channelId) return;
    this.enqueuePersistence(async () => {
      await this.options.pool.query(
        `update public.channels
         set
           history_sync_started_at = coalesce(
             history_sync_started_at,
             pg_catalog.now()
           ),
           history_sync_progress = case
             when $2::numeric is not null then greatest(
               coalesce(history_sync_progress, 0),
               pg_catalog.round($2::numeric)::smallint
             )
             else history_sync_progress
           end,
           history_sync_completed_at = case
             when $2::numeric >= 100 then coalesce(
               history_sync_completed_at,
               pg_catalog.now()
             )
             else history_sync_completed_at
           end,
           updated_at = pg_catalog.now()
         where id = $1
           and status = 'connected'::public.channel_status`,
        [this.channelId, batch.progress ?? null],
      );
    });
  }

  private persistError(error: string): void {
    if (this.stopped || !this.channelId) return;
    this.enqueuePersistence(async () => {
      await this.options.pool.query(
        `update public.channels
         set last_error = $2, updated_at = pg_catalog.now()
         where id = $1`,
        [this.channelId, error],
      );
    });
  }

  private scheduleRecoveryTimeout(): void {
    if (this.recoveryTimer || this.stopped || !this.channelId) return;
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = null;
      if (this.stopped || !this.channelId) return;
      const error = 'WhatsApp não reconectou em cinco minutos.';
      this.options.logger.error(
        { channelId: this.channelId },
        'WhatsApp reconnection timed out; alerts are deferred',
      );
      this.persistError(error);
    }, 5 * 60_000);
    this.recoveryTimer.unref();
  }

  private async startListener(): Promise<void> {
    let client: PoolClient | null = null;
    try {
      client = await this.options.pool.connect();
      if (this.stopped) {
        client.release();
        return;
      }
      this.listenerClient = client;
      const notificationHandler = () => void this.processCommands();
      const errorHandler = (error: Error) => {
        this.failListener(client!, error);
      };
      const endHandler = () => {
        this.failListener(
          client!,
          new Error('WhatsApp command listener connection ended'),
        );
      };
      this.listenerNotificationHandler = notificationHandler;
      this.listenerErrorHandler = errorHandler;
      this.listenerEndHandler = endHandler;
      client.on('notification', notificationHandler);
      client.on('error', errorHandler);
      client.on('end', endHandler);
      await client.query('listen channel_commands');
    } catch (error) {
      if (client && this.listenerClient === client) {
        this.failListener(
          client,
          error instanceof Error ? error : new Error(String(error)),
        );
        return;
      }
      if (this.stopped || client) return;
      this.options.logger.warn(
        { err: error },
        'Unable to listen for WhatsApp commands; polling continues',
      );
      this.scheduleListenerRetry();
    }
  }

  private async closeListener(): Promise<void> {
    const client = this.listenerClient;
    if (client) this.detachListener(client);
    if (this.listenerRetryTimer) clearTimeout(this.listenerRetryTimer);
    this.listenerRetryTimer = null;
    if (!client) return;
    try {
      await client.query('unlisten channel_commands');
    } catch {
      client.release(true);
      return;
    }
    client.release();
  }

  private closeListenerWithoutUnlisten(): void {
    const client = this.listenerClient;
    if (!client) return;
    this.detachListener(client);
    try {
      client.release(new Error('WhatsApp worker abort after fatal failure'));
    } catch (error) {
      this.options.logger.warn(
        { err: error },
        'Unable to release WhatsApp listener during fatal abort',
      );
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
        'Unable to release the failed WhatsApp command listener',
      );
    }
    void this.options
      .onFatal('channel commands LISTEN connection', error)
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
      void this.startListener();
    }, 5000);
    this.listenerRetryTimer.unref();
  }

  private processCommands(): Promise<void> {
    if (this.commandPromise) return this.commandPromise;
    if (this.stopped || !this.channelId || !this.provider) {
      return Promise.resolve();
    }

    this.commandPromise = this.drainCommands()
      .catch((error: unknown) => {
        this.options.logger.error(
          { err: error, channelId: this.channelId },
          'Unable to process WhatsApp channel commands',
        );
      })
      .finally(() => {
        this.commandPromise = null;
      });
    return this.commandPromise;
  }

  private async drainCommands(): Promise<void> {
    while (!this.stopped) {
      const command = await this.claimCommand();
      if (!command || this.aborted) return;

      try {
        await this.runCommand(command.command);
        if (this.aborted) return;
        await this.setCommandStatus(command.id, 'done', null);
      } catch (error) {
        if (this.aborted) return;
        const message =
          error instanceof Error ? error.message : 'Falha desconhecida.';
        this.persistError(message);
        await this.setCommandStatus(command.id, 'failed', message);
      }
    }
  }

  private async claimCommand(): Promise<ChannelCommandRow | null> {
    const { rows } = await this.options.pool.query<ChannelCommandRow>(
      `update public.channel_commands
       set status = 'processing'
       where id = (
         select id
         from public.channel_commands
         where channel_id = $1
           and status = 'pending'
         order by created_at, id
         for update skip locked
         limit 1
       )
       returning id, command::text as command`,
      [this.channelId],
    );
    return rows[0] ?? null;
  }

  private async runCommand(
    command: ChannelCommandRow['command'],
  ): Promise<void> {
    if (!this.provider) return;
    if (command === 'connect') {
      await this.provider.connect();
    } else if (command === 'reconnect') {
      await this.provider.disconnect();
      await this.provider.connect();
    } else {
      await this.provider.disconnect({ logout: true });
    }
  }

  private async setCommandStatus(
    id: string,
    status: 'done' | 'failed',
    error: string | null,
  ): Promise<void> {
    await this.options.pool.query(
      `update public.channel_commands
       set
         status = $2::public.command_status,
         error = $3,
         processed_at = pg_catalog.now()
       where id = $1`,
      [id, status, error],
    );
  }

  private enqueuePersistence(write: () => Promise<void>): void {
    this.persistencePromise = this.persistencePromise
      .then(() => (this.aborted ? undefined : write()))
      .catch((error: unknown) => {
        this.options.logger.error(
          { err: error, channelId: this.channelId },
          'Unable to persist WhatsApp channel state',
        );
      });
  }
}
