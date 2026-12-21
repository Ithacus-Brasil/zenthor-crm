import {
  collapseQuickReplySpaces,
  decideAutomatedSend,
  formatVisitTime,
  renderTemplate,
  TIMEZONE,
  type AutomationDecision,
  type Holiday,
  type OpeningHours,
  zonedLocalDayKey,
} from '@zenthor/core';
import type { Pool, PoolClient } from 'pg';
import type { Logger } from 'pino';
import { captureFinalJobFailure } from '../sentry.js';

type ScheduledMessageRow = {
  id: string;
  contact_id: string;
  visit_id: string | null;
  code: 'M5';
};

type ScheduledCandidate = {
  id: string;
  contact_id: string;
};

type ContactRow = {
  id: string;
  name: string | null;
  model_interest_id: string | null;
  opt_out: boolean;
  automations_paused: boolean;
  last_inbound_at: Date | string | null;
  is_demo: boolean;
  stage_system_kind: string | null;
};

type VisitRow = {
  id: string;
  status: string;
  starts_at: Date | string;
  product_id: string | null;
};

type ChannelRow = {
  id: string;
};

type AutomationMessageRow = {
  enabled: boolean;
  template: string;
};

type StoreRow = {
  store_name: string;
  timezone: string;
};

type OpeningHoursRow = {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  closed: boolean;
};

type ConversationRow = {
  id: string;
  inbox: 'sales' | 'other';
};

type RowOutcome = {
  found: boolean;
  excludeId?: string;
};

export type AutomationSchedulerOptions = {
  pool: Pool;
  logger: Logger;
  channelStatus: () => string | null;
  tickMs: number;
  batchSize: number;
  now?: () => Date;
};

const ACCEPTED_MESSAGE_STATUSES = ['sent', 'delivered', 'read'];
const TEMPLATE_VARIABLES = new Set(['name', 'model', 'store_name', 'time']);
type Weekday = OpeningHours[number]['weekday'];
type LocalTime = NonNullable<OpeningHours[number]['opensAt']>;

function asDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? value : new Date(value);
}

function normalizeTime(value: string | null): LocalTime | null {
  if (value === null) return null;
  const normalized = value.slice(0, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)) {
    throw new RangeError('Invalid store opening time');
  }
  return normalized as LocalTime;
}

function normalizeWeekday(value: number): Weekday {
  if (!Number.isInteger(value) || value < 0 || value > 6) {
    throw new RangeError('Invalid store opening weekday');
  }
  return value as Weekday;
}

function normalizeHolidayDate(value: string): Holiday['date'] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('Invalid store holiday date');
  }
  return value as Holiday['date'];
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

function isAutomationDecision(
  decision: AutomationDecision,
): decision is Extract<AutomationDecision, { action: 'send' }> {
  return decision.action === 'send';
}

export class AutomationScheduler {
  private readonly now: () => Date;
  private readonly failures = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private aborted = false;
  private activeClient: PoolClient | null = null;
  private tickPromise: Promise<void> | null = null;

  constructor(private readonly options: AutomationSchedulerOptions) {
    this.now = options.now ?? (() => new Date());
  }

  start(): void {
    if (this.running || this.aborted) return;
    this.running = true;
    this.scheduleNext(0);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.tickPromise;
  }

  abort(): void {
    this.running = false;
    this.aborted = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;

    const client = this.activeClient;
    this.activeClient = null;
    client?.release(new Error('Automation scheduler aborted'));
  }

  async runOnce(): Promise<void> {
    if (this.aborted) return;
    if (this.tickPromise) return this.tickPromise;

    this.tickPromise = this.processBatch().finally(() => {
      this.tickPromise = null;
    });
    return this.tickPromise;
  }

  private scheduleNext(delay: number): void {
    if (!this.running || this.aborted) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.runOnce().finally(() => {
        this.scheduleNext(this.options.tickMs);
      });
    }, delay);
    this.timer.unref();
  }

  private async processBatch(): Promise<void> {
    const excludedIds: string[] = [];

    for (let index = 0; index < this.options.batchSize; index += 1) {
      if (this.aborted) return;

      const outcome = await this.processOne(excludedIds);
      if (!outcome.found) break;
      if (outcome.excludeId) excludedIds.push(outcome.excludeId);
    }

    if (!this.aborted) await this.processFollowUps();
    if (!this.aborted) await this.processHandoffAlerts();
    if (!this.aborted) await this.processRecovery();
  }

  private async processFollowUps(): Promise<void> {
    let client: PoolClient | null = null;

    try {
      client = await this.options.pool.connect();
      if (this.aborted) {
        client.release(new Error('Automation scheduler aborted'));
        return;
      }
      this.activeClient = client;

      await client.query('begin');
      const result = await client.query<{ counts: Record<string, number> }>(
        'select public.process_follow_ups($1) as counts',
        [this.now()],
      );
      await client.query('commit');

      const counts = result.rows[0]?.counts ?? {};
      const fields = {
        component: 'automation_scheduler',
        followUpCounts: counts,
      };
      this.options.logger.debug(fields, 'Follow-up processing completed');
      if (Object.values(counts).some((count) => Number(count) > 0)) {
        this.options.logger.info(fields, 'Follow-up work created');
      }
    } catch (error) {
      if (client && !this.aborted) {
        await client.query('rollback').catch(() => undefined);
      }
      if (this.aborted) return;

      this.options.logger.error(
        {
          component: 'automation_scheduler',
          errorName: errorName(error),
        },
        'Follow-up processing failed',
      );
      captureFinalJobFailure(
        error instanceof Error
          ? error
          : new Error('Follow-up processing failed'),
        'automation_follow_ups',
      );
    } finally {
      if (client && this.activeClient === client) {
        this.activeClient = null;
        client.release();
      }
    }
  }

  private async processHandoffAlerts(): Promise<void> {
    let client: PoolClient | null = null;

    try {
      client = await this.options.pool.connect();
      if (this.aborted) {
        client.release(new Error('Automation scheduler aborted'));
        return;
      }
      this.activeClient = client;

      await client.query('begin');
      const result = await client.query<{ processed: number }>(
        'select public.process_handoff_alerts($1) as processed',
        [this.now()],
      );
      await client.query('commit');

      const processed = Number(result.rows[0]?.processed ?? 0);
      const fields = {
        component: 'automation_scheduler',
        handoffAlertsProcessed: processed,
      };
      this.options.logger.debug(fields, 'Handoff alert processing completed');
      if (processed > 0) {
        this.options.logger.info(fields, 'Handoff response alerts sent');
      }
    } catch (error) {
      if (client && !this.aborted) {
        await client.query('rollback').catch(() => undefined);
      }
      if (this.aborted) return;

      this.options.logger.error(
        {
          component: 'automation_scheduler',
          errorName: errorName(error),
        },
        'Handoff alert processing failed',
      );
      captureFinalJobFailure(
        error instanceof Error
          ? error
          : new Error('Handoff alert processing failed'),
        'automation_handoff_alerts',
      );
    } finally {
      if (client && this.activeClient === client) {
        this.activeClient = null;
        client.release();
      }
    }
  }

  private async processRecovery(): Promise<void> {
    let client: PoolClient | null = null;

    try {
      client = await this.options.pool.connect();
      if (this.aborted) {
        client.release(new Error('Automation scheduler aborted'));
        return;
      }
      this.activeClient = client;

      await client.query('begin');
      const result = await client.query<{ counts: Record<string, number> }>(
        'select public.process_recovery($1) as counts',
        [this.now()],
      );
      await client.query('commit');

      const counts = result.rows[0]?.counts ?? {};
      const fields = {
        component: 'automation_scheduler',
        recoveryCounts: counts,
      };
      this.options.logger.debug(fields, 'Recovery processing completed');
      if (Object.values(counts).some((count) => Number(count) > 0)) {
        this.options.logger.info(fields, 'Recovery work created');
      }
    } catch (error) {
      if (client && !this.aborted) {
        await client.query('rollback').catch(() => undefined);
      }
      if (this.aborted) return;

      this.options.logger.error(
        {
          component: 'automation_scheduler',
          errorName: errorName(error),
        },
        'Recovery processing failed',
      );
      captureFinalJobFailure(
        error instanceof Error
          ? error
          : new Error('Recovery processing failed'),
        'automation_recovery',
      );
    } finally {
      if (client && this.activeClient === client) {
        this.activeClient = null;
        client.release();
      }
    }
  }

  private async processOne(excludeIds: string[]): Promise<RowOutcome> {
    let client: PoolClient | null = null;
    let scheduledMessageId: string | null = null;
    let foundRow = false;

    try {
      client = await this.options.pool.connect();
      if (this.aborted) {
        client.release(new Error('Automation scheduler aborted'));
        return { found: false };
      }
      this.activeClient = client;
      const now = this.now();

      await client.query('begin');
      const claim = await client.query<ScheduledCandidate>(
        `select scheduled.id, scheduled.contact_id
         from public.scheduled_messages as scheduled
         join public.contacts as contact
           on contact.id = scheduled.contact_id
         where contact.is_demo = false
           and scheduled.status = 'scheduled'::public.scheduled_message_status
           and scheduled.code = 'M5'::public.automation_code
           and scheduled.scheduled_for <= $1
           and not (scheduled.id = any($2::uuid[]))
         order by scheduled.scheduled_for, scheduled.id
         limit 1`,
        [now, excludeIds],
      );

      const candidate = claim.rows[0];
      if (!candidate) {
        await client.query('commit');
        return { found: false };
      }

      foundRow = true;
      scheduledMessageId = candidate.id;
      const contactResult = await client.query<ContactRow>(
        `select
           contact.id,
           contact.name,
           contact.model_interest_id,
           contact.opt_out,
           contact.automations_paused,
           contact.last_inbound_at,
           contact.is_demo,
           (
             select stage.system_kind::text
             from public.pipeline_stages as stage
             where stage.id = contact.stage_id
           ) as stage_system_kind
         from public.contacts as contact
         where contact.id = $1
         for update of contact`,
        [candidate.contact_id],
      );
      const contact = contactResult.rows[0] ?? null;
      if (contact?.is_demo) {
        await this.skipMessage(client, candidate.id, 'demo_contact');
        await client.query('commit');
        this.failures.delete(candidate.id);
        return { found: true };
      }
      if (contact?.stage_system_kind === 'disqualified') {
        await this.skipMessage(client, candidate.id, 'disqualified_stage');
        await client.query('commit');
        this.failures.delete(candidate.id);
        return { found: true };
      }

      const linkResult = await client.query<{
        contact_id: string;
        visit_id: string | null;
      }>(
        `select contact_id, visit_id
         from public.scheduled_messages
         where id = $1`,
        [candidate.id],
      );
      const link = linkResult.rows[0];
      if (!link || link.contact_id !== candidate.contact_id) {
        await client.query('commit');
        this.failures.delete(candidate.id);
        return { found: true, excludeId: candidate.id };
      }

      let visit: VisitRow | null = null;
      if (link.visit_id) {
        const visitResult = await client.query<VisitRow>(
          `select id, status, starts_at, product_id
           from public.visits
           where id = $1
             and contact_id = $2
           for share`,
          [link.visit_id, candidate.contact_id],
        );
        visit = visitResult.rows[0] ?? null;
      }

      const scheduledResult = await client.query<ScheduledMessageRow>(
        `select scheduled.id, scheduled.contact_id, scheduled.visit_id, scheduled.code
         from public.scheduled_messages as scheduled
         join public.contacts as contact
           on contact.id = scheduled.contact_id
         where scheduled.id = $1
           and contact.is_demo = false
           and scheduled.status = 'scheduled'::public.scheduled_message_status
           and scheduled.scheduled_for <= $2
         for update of scheduled`,
        [candidate.id, now],
      );
      const scheduled = scheduledResult.rows[0];
      if (
        !scheduled ||
        scheduled.contact_id !== candidate.contact_id ||
        scheduled.visit_id !== link.visit_id
      ) {
        await client.query('commit');
        this.failures.delete(candidate.id);
        return { found: true, excludeId: candidate.id };
      }

      await this.processScheduledMessage(
        client,
        scheduled,
        now,
        contact,
        visit,
      );
      await client.query('commit');
      this.failures.delete(scheduled.id);
      return { found: true };
    } catch (error) {
      if (client && !this.aborted) {
        await client.query('rollback').catch(() => undefined);
      }
      if (this.aborted) return { found: foundRow };

      if (scheduledMessageId) {
        const failures = (this.failures.get(scheduledMessageId) ?? 0) + 1;
        this.failures.set(scheduledMessageId, failures);
        this.options.logger.error(
          {
            component: 'automation_scheduler',
            scheduledMessageId,
            errorName: errorName(error),
            consecutiveFailures: failures,
          },
          'Automation scheduled message failed',
        );
        captureFinalJobFailure(
          error instanceof Error
            ? error
            : new Error('Automation scheduler failed'),
          'automation_scheduler',
        );

        if (failures >= 5) {
          if (await this.markFailed(client!, scheduledMessageId)) {
            this.failures.delete(scheduledMessageId);
          }
        }
        return { found: true, excludeId: scheduledMessageId };
      }

      this.options.logger.error(
        {
          component: 'automation_scheduler',
          errorName: errorName(error),
        },
        'Automation scheduler tick failed',
      );
      captureFinalJobFailure(
        error instanceof Error
          ? error
          : new Error('Automation scheduler failed'),
        'automation_scheduler',
      );
      return { found: false };
    } finally {
      if (client && this.activeClient === client) {
        this.activeClient = null;
        client.release();
      }
    }
  }

  private async processScheduledMessage(
    client: PoolClient,
    scheduled: ScheduledMessageRow,
    now: Date,
    contact: ContactRow | null,
    visit: VisitRow | null,
  ): Promise<void> {
    if (!contact) throw new Error('Automation contact missing');

    if (!visit) {
      await this.skipMessage(client, scheduled.id, 'visit_not_scheduled');
      return;
    }

    const [
      settingsResult,
      automationResult,
      storeResult,
      hoursResult,
      holidaysResult,
      channelResult,
    ] = await Promise.all([
      client.query<{ automations_enabled: boolean }>(
        `select automations_enabled
           from public.app_settings
           where id = 1`,
      ),
      client.query<AutomationMessageRow>(
        `select enabled, template
           from public.automation_messages
           where code = $1::public.automation_code`,
        [scheduled.code],
      ),
      client.query<StoreRow>(
        `select store_name, timezone
           from public.store_settings
           where id = 1`,
      ),
      client.query<OpeningHoursRow>(
        `select weekday, opens_at::text, closes_at::text, closed
           from public.opening_hours
           order by weekday`,
      ),
      client.query<{ date: string }>(`select date::text from public.holidays`),
      client.query<ChannelRow>(
        `select id from public.channels order by created_at, id limit 1`,
      ),
    ]);

    const settings = settingsResult.rows[0];
    const automation = automationResult.rows[0];
    const store = storeResult.rows[0];
    if (!settings || !automation || !store) {
      throw new Error('Automation settings missing');
    }

    const timezone = store.timezone || TIMEZONE;
    const channel = channelResult.rows[0] ?? null;
    let existingConversation: ConversationRow | null = null;
    if (channel) {
      const conversationResult = await client.query<ConversationRow>(
        `select id, inbox
         from public.conversations
         where channel_id = $1
          and contact_id = $2`,
        [channel.id, contact.id],
      );
      existingConversation = conversationResult.rows[0] ?? null;
    }

    const localDay = zonedLocalDayKey(now, timezone);
    const automatedResult = await client.query<{
      sent_today: number | string;
      last_automated_at: Date | string | null;
    }>(
      `select
         count(*) filter (
           where message.created_at >=
             (($2::date)::timestamp at time zone $3)
             and message.created_at <
             ((($2::date + 1)::timestamp) at time zone $3)
         ) as sent_today,
         max(message.created_at) as last_automated_at
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       where conversation.contact_id = $1
         and message.sender_kind = 'automation'::public.sender_kind
         and message.direction = 'out'::public.message_direction
         and message.status = any($4::public.message_status[])`,
      [contact.id, localDay, timezone, ACCEPTED_MESSAGE_STATUSES],
    );

    const productId = visit.product_id ?? contact.model_interest_id;
    const productResult = productId
      ? await client.query<{
          brand: string;
          model: string;
          version: string | null;
        }>(
          `select brand, model, version
           from public.products
           where id = $1`,
          [productId],
        )
      : null;
    const product = productResult?.rows[0] ?? null;
    const model = product
      ? [product.brand, product.model, product.version]
          .filter(Boolean)
          .join(' ')
      : null;
    const openings: OpeningHours = hoursResult.rows.map((row) => ({
      weekday: normalizeWeekday(row.weekday),
      opensAt: normalizeTime(row.opens_at),
      closesAt: normalizeTime(row.closes_at),
      closed: row.closed,
    }));
    const holidays: Holiday[] = holidaysResult.rows.map(({ date }) => ({
      date: normalizeHolidayDate(date),
    }));
    const lastAutomated = automatedResult.rows[0];

    const decision = decideAutomatedSend({
      now,
      timezone,
      visit: {
        status: visit.status,
        startsAt: asDate(visit.starts_at)!,
      },
      globalEnabled: settings.automations_enabled,
      templateEnabled: automation.enabled,
      contact: {
        optOut: contact.opt_out,
        automationsPaused: contact.automations_paused,
      },
      conversationInbox: existingConversation?.inbox ?? null,
      channelExists: channel !== null,
      channelConnected: this.options.channelStatus() === 'connected',
      lastInboundAt: asDate(contact.last_inbound_at),
      automatedSentToday: Number(lastAutomated?.sent_today ?? 0),
      lastAutomatedAt: asDate(lastAutomated?.last_automated_at ?? null),
      hours: openings,
      holidays,
    });

    if (decision.action === 'defer') {
      await client.query(
        `update public.scheduled_messages
         set scheduled_for = $2,
             skip_reason = $3
         where id = $1
           and status = 'scheduled'::public.scheduled_message_status`,
        [scheduled.id, decision.until, `deferred:${decision.reason}`],
      );
      return;
    }
    if (!isAutomationDecision(decision)) {
      await this.skipMessage(client, scheduled.id, decision.reason);
      return;
    }

    if (!channel) {
      await this.skipMessage(client, scheduled.id, 'no_channel');
      return;
    }

    const salesConversation = await this.ensureSalesConversation(
      client,
      channel.id,
      contact.id,
    );
    if (salesConversation.inbox !== 'sales') {
      await this.skipMessage(client, scheduled.id, 'other_inbox');
      return;
    }
    const text = this.renderMessage(
      automation.template,
      contact.name,
      model,
      store.store_name,
      formatVisitTime(asDate(visit.starts_at)!, timezone),
    );
    if (text.trim().length === 0) {
      await this.skipMessage(client, scheduled.id, 'empty_message');
      return;
    }
    const inserted = await client.query<{ id: string }>(
      `insert into public.messages (
         conversation_id,
         channel_id,
         direction,
         sender_kind,
         type,
         body,
         client_id,
         status
       )
       values (
         $1,
         $2,
         'out'::public.message_direction,
         'automation'::public.sender_kind,
         'text'::public.message_type,
         $3,
         $4,
         'queued'::public.message_status
       )
       on conflict (client_id) do nothing
       returning id`,
      [salesConversation.id, channel.id, text, scheduled.id],
    );
    const existingMessage = inserted.rows[0]
      ? null
      : await client.query<{
          id: string;
          sender_kind: string;
          direction: string;
          conversation_id: string;
        }>(
          `select id, sender_kind, direction, conversation_id
           from public.messages
           where client_id = $1`,
          [scheduled.id],
        );
    const existing = existingMessage?.rows[0];
    if (
      !inserted.rows[0] &&
      (!existing ||
        existing.sender_kind !== 'automation' ||
        existing.direction !== 'out' ||
        existing.conversation_id !== salesConversation.id)
    ) {
      await this.skipMessage(client, scheduled.id, 'client_id_conflict');
      this.options.logger.warn(
        { code: scheduled.code, skipReason: 'client_id_conflict' },
        'Automation message skipped because client_id conflicts',
      );
      return;
    }
    const messageId = inserted.rows[0]?.id ?? existing?.id ?? null;
    if (!messageId) throw new Error('Automation message insert failed');

    const mediaResult = await client.query<{
      position: number;
      source_media_id: string | null;
      saved_file_id: string | null;
    }>(
      `select position, source_media_id, saved_file_id
       from public.automation_message_media
       where code = $1::public.automation_code
       order by position`,
      [scheduled.code],
    );
    for (const media of mediaResult.rows) {
      await client.query(
        `insert into public.messages (
           conversation_id,
           channel_id,
           direction,
           sender_kind,
           type,
           media_path,
           caption,
           source_media_id,
           saved_file_id,
           client_id,
           status
         )
         values (
           $1,
           $2,
           'out'::public.message_direction,
           'automation'::public.sender_kind,
           'image'::public.message_type,
           null,
           null,
           $3,
           $4,
           md5($5::text || ':img:' || $6::text)::uuid,
           'queued'::public.message_status
         )
         on conflict (client_id) do nothing`,
        [
          salesConversation.id,
          channel.id,
          media.source_media_id,
          media.saved_file_id,
          scheduled.id,
          media.position,
        ],
      );
    }

    await client.query(
      `update public.scheduled_messages
       set status = 'sent'::public.scheduled_message_status,
           conversation_id = $2,
           message_id = $3,
           skip_reason = null
       where id = $1`,
      [scheduled.id, salesConversation.id, messageId],
    );
    await this.addAutomationActivity(client, contact.id, scheduled);
  }

  private async ensureSalesConversation(
    client: PoolClient,
    channelId: string,
    contactId: string,
  ): Promise<ConversationRow> {
    const inserted = await client.query<ConversationRow>(
      `insert into public.conversations (
         channel_id,
         contact_id,
         inbox
       )
       values ($1, $2, 'sales'::public.inbox_kind)
       on conflict (channel_id, contact_id) do nothing
       returning id, inbox`,
      [channelId, contactId],
    );
    const conversation =
      inserted.rows[0] ??
      (
        await client.query<ConversationRow>(
          `select id, inbox
           from public.conversations
           where channel_id = $1
             and contact_id = $2`,
          [channelId, contactId],
        )
      ).rows[0];

    if (!conversation) throw new Error('Automation conversation missing');
    return conversation;
  }

  private renderMessage(
    template: string,
    name: string | null,
    model: string | null,
    storeName: string | null,
    time: string,
  ): string {
    const safeTemplate = template.replace(
      /\{([^{}]+)\}/g,
      (placeholder, variable: string) =>
        TEMPLATE_VARIABLES.has(variable) ? placeholder : '',
    );
    const rendered = renderTemplate(safeTemplate, {
      name,
      model,
      store_name: storeName,
      time,
    });

    return collapseQuickReplySpaces(rendered.text);
  }

  private async skipMessage(
    client: PoolClient,
    scheduledMessageId: string,
    reason: string,
  ): Promise<void> {
    await client.query(
      `update public.scheduled_messages
       set status = 'skipped'::public.scheduled_message_status,
           skip_reason = $2
       where id = $1
         and status = 'scheduled'::public.scheduled_message_status`,
      [scheduledMessageId, reason],
    );
  }

  private async addAutomationActivity(
    client: PoolClient,
    contactId: string,
    scheduled: ScheduledMessageRow,
  ): Promise<void> {
    const activityType = await client.query<{ exists: boolean }>(
      `select exists (
         select 1
         from pg_catalog.pg_enum as activity_enum
         join pg_catalog.pg_type as activity_type
           on activity_type.oid = activity_enum.enumtypid
         where activity_type.oid = 'public.activity_type'::pg_catalog.regtype
           and activity_enum.enumlabel = 'automation_sent'
       ) as exists`,
    );
    if (!activityType.rows[0]?.exists) return;

    await client.query(
      `insert into public.activities (
         contact_id,
         type,
         payload,
         actor_kind
       )
       values (
         $1,
         $2::public.activity_type,
         $3::jsonb,
         'system'::public.actor_kind
       )`,
      [
        contactId,
        'automation_sent',
        JSON.stringify({
          code: scheduled.code,
          visit_id: scheduled.visit_id,
          scheduled_message_id: scheduled.id,
        }),
      ],
    );
  }

  private async markFailed(
    client: PoolClient,
    scheduledMessageId: string,
  ): Promise<boolean> {
    try {
      await client.query('begin');
      const failureTime = this.now();
      const candidate = await client.query<{
        contact_id: string;
        visit_id: string | null;
      }>(
        `select contact_id, visit_id
         from public.scheduled_messages
         where id = $1
           and status = 'scheduled'::public.scheduled_message_status
           and scheduled_for <= $2`,
        [scheduledMessageId, failureTime],
      );
      const initialLink = candidate.rows[0];
      if (!initialLink) {
        await client.query('commit');
        return true;
      }

      await client.query(
        `select id
         from public.contacts
         where id = $1
         for update`,
        [initialLink.contact_id],
      );

      const linkResult = await client.query<{
        contact_id: string;
        visit_id: string | null;
      }>(
        `select contact_id, visit_id
         from public.scheduled_messages
         where id = $1`,
        [scheduledMessageId],
      );
      const link = linkResult.rows[0];
      if (!link || link.contact_id !== initialLink.contact_id) {
        await client.query('commit');
        return true;
      }

      if (link.visit_id) {
        await client.query(
          `select id
           from public.visits
           where id = $1
             and contact_id = $2
           for share`,
          [link.visit_id, link.contact_id],
        );
      }

      const scheduledResult = await client.query<{
        contact_id: string;
        visit_id: string | null;
      }>(
        `select contact_id, visit_id
         from public.scheduled_messages
         where id = $1
           and status = 'scheduled'::public.scheduled_message_status
           and scheduled_for <= $2
         for update`,
        [scheduledMessageId, failureTime],
      );
      const scheduled = scheduledResult.rows[0];
      if (
        !scheduled ||
        scheduled.contact_id !== initialLink.contact_id ||
        scheduled.visit_id !== link.visit_id
      ) {
        await client.query('commit');
        return true;
      }

      await client.query(
        `update public.scheduled_messages
         set status = 'failed'::public.scheduled_message_status,
             skip_reason = 'error'
         where id = $1
           and status = 'scheduled'::public.scheduled_message_status
           and scheduled_for <= $2`,
        [scheduledMessageId, failureTime],
      );
      await client.query('commit');
      return true;
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      if (this.aborted) return false;
      this.options.logger.error(
        {
          component: 'automation_scheduler',
          scheduledMessageId,
          errorName: errorName(error),
        },
        'Unable to mark automation scheduled message failed',
      );
      captureFinalJobFailure(
        error instanceof Error
          ? error
          : new Error('Automation scheduler failed'),
        'automation_scheduler',
      );
      return false;
    }
  }
}
