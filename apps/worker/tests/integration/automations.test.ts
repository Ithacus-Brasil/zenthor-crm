import { randomUUID } from 'node:crypto';
import {
  zonedLocalDayKey,
  zonedLocalTimeToDate,
  TIMEZONE,
} from '@zenthor/core';
import { Pool } from 'pg';
import pino from 'pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FakeChannelProvider } from '../../src/channel/fake-provider.js';
import { AutomationScheduler } from '../../src/automations/scheduler.js';
import { OutboundSender } from '../../src/outbound/sender.js';

type ScheduledState = {
  id: string;
  status: string;
  skip_reason: string | null;
  message_id: string | null;
  scheduled_for: Date;
};

type AutomationMessageState = {
  id: string;
  body: string;
  status: string;
};

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const pool = new Pool({ connectionString: databaseUrl });
const logger = pino({ level: 'silent' });
const createdUsers: string[] = [];
const createdContacts: string[] = [];
const createdVisits: string[] = [];
const createdSchedules: string[] = [];
const createdTasks: string[] = [];
const createdChannels: string[] = [];
const createdProducts: string[] = [];
const createdSavedFiles: string[] = [];
const schedulers: AutomationScheduler[] = [];
const senders: OutboundSender[] = [];
let defaultM5Template: string | null = null;
let testChannelId: string | null = null;

function nextDay(dayKey: string): string {
  const day = new Date(`${dayKey}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function weekday(dayKey: string): number {
  return new Date(`${dayKey}T00:00:00.000Z`).getUTCDay();
}

function nextWeekday(dayKey: string, beforeFriday = false): string {
  let candidate = nextDay(dayKey);
  for (let offset = 0; offset < 7; offset += 1) {
    const candidateWeekday = weekday(candidate);
    if (candidateWeekday >= 1 && candidateWeekday <= (beforeFriday ? 4 : 5)) {
      return candidate;
    }
    candidate = nextDay(candidate);
  }
  throw new Error('Unable to find a weekday for automation integration test');
}

function visitTimes(
  dayKey = nextWeekday(zonedLocalDayKey(new Date(), TIMEZONE)),
) {
  return {
    dayKey,
    now: zonedLocalTimeToDate(dayKey, '09:00', TIMEZONE),
    startsAt: zonedLocalTimeToDate(dayKey, '10:00', TIMEZONE),
  };
}

async function createSeller(): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into auth.users (
       id,
       email,
       raw_app_meta_data,
       raw_user_meta_data
     )
     values ($1, $2, '{"role":"seller"}', '{"full_name":"Automation Test Seller"}')`,
    [id, `automation-${id}@example.test`],
  );
  createdUsers.push(id);
  return id;
}

async function createContact(
  options: {
    optOut?: boolean;
    lastInboundAt?: Date;
    name?: string | null;
  } = {},
): Promise<string> {
  const id = randomUUID();
  const number = `1555${randomUUID().replace(/\D/g, '').slice(0, 8)}`;
  await pool.query(
    `insert into public.contacts (
       id,
       name,
       phone_e164,
       wa_jid,
       opt_out,
       last_inbound_at,
       assignee_kind
     )
     values ($1, $2, $3, $4, $5, $6, 'none')`,
    [
      id,
      options.name === undefined ? 'Ana Automation' : options.name,
      `+${number}`,
      `${number}@s.whatsapp.net`,
      options.optOut ?? false,
      options.lastInboundAt ?? null,
    ],
  );
  createdContacts.push(id);
  return id;
}

async function createVisit(
  contactId: string,
  sellerId: string,
  startsAt: Date,
): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into public.visits (
       id,
       contact_id,
       seller_id,
       starts_at,
       duration_min,
       status,
       created_by_kind
     )
     values ($1, $2, $3, $4, 60, 'scheduled', 'user')`,
    [id, contactId, sellerId, startsAt],
  );
  createdVisits.push(id);
  return id;
}

async function createScheduledMessage(
  contactId: string,
  visitId: string,
  code: 'M5',
  scheduledFor: Date,
): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into public.scheduled_messages (
       id,
       contact_id,
       visit_id,
       code,
       scheduled_for
     )
     values ($1, $2, $3, $4::public.automation_code, $5)`,
    [id, contactId, visitId, code, scheduledFor],
  );
  createdSchedules.push(id);
  return id;
}

async function createLegacyM6Schedule(
  contactId: string,
  visitId: string,
  scheduledFor: Date,
): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `insert into public.scheduled_messages (
       id,
       contact_id,
       visit_id,
       code,
       scheduled_for
     )
     values ($1, $2, $3, 'M6'::public.automation_code, $4)`,
    [id, contactId, visitId, scheduledFor],
  );
  createdSchedules.push(id);
  return id;
}

async function queueAutomationMessage(scheduledId: string): Promise<string> {
  const channelId = await ensureChannel();
  const conversation = await pool.query<{ id: string }>(
    `insert into public.conversations (channel_id, contact_id, inbox)
     select $1, scheduled.contact_id, 'sales'
     from public.scheduled_messages as scheduled
     where scheduled.id = $2
     returning id`,
    [channelId, scheduledId],
  );
  const conversationId = conversation.rows[0]?.id;
  if (!conversationId)
    throw new Error('Scheduled conversation was not created');

  const messageId = randomUUID();
  await pool.query(
    `insert into public.messages (
       id,
       channel_id,
       conversation_id,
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
       $3,
       'out',
       'automation',
       'text',
       'Automation reminder',
       $4,
       'queued'
     )`,
    [messageId, channelId, conversationId, scheduledId],
  );
  await pool.query(
    `update public.scheduled_messages
     set status = 'sent'::public.scheduled_message_status,
         conversation_id = $2,
         message_id = $3
     where id = $1`,
    [scheduledId, conversationId, messageId],
  );
  return messageId;
}

async function ensureChannel(): Promise<string> {
  if (testChannelId) return testChannelId;
  const existing = await pool.query<{ id: string }>(
    `select id from public.channels order by created_at, id limit 1`,
  );
  if (existing.rows[0]) {
    testChannelId = existing.rows[0].id;
    return testChannelId;
  }

  testChannelId = randomUUID();
  await pool.query(
    `insert into public.channels (id, provider, label, status)
     values ($1, 'baileys', 'Automation integration', 'connected')`,
    [testChannelId],
  );
  createdChannels.push(testChannelId);
  return testChannelId;
}

async function createScheduler(
  now: Date,
  batchSize = 10,
  schedulerPool: Pool = pool,
): Promise<AutomationScheduler> {
  const scheduler = new AutomationScheduler({
    pool: schedulerPool,
    logger,
    channelStatus: () => 'connected',
    tickMs: 30_000,
    batchSize,
    now: () => now,
  });
  schedulers.push(scheduler);
  return scheduler;
}

function observeSchedulerPool(
  observe: (query: string, rows: unknown[]) => Promise<void> | void,
): Pool {
  return {
    connect: async () => {
      const client = await pool.connect();
      const query = client.query.bind(client);
      const release = client.release.bind(client);
      client.query = (async (queryText: string, values?: unknown[]) => {
        const result = await query(queryText, values as never);
        await observe(queryText, result.rows);
        return result;
      }) as typeof client.query;
      client.release = ((error?: Error | boolean) => {
        client.query = query as typeof client.query;
        client.release = release;
        release(error);
      }) as typeof client.release;
      return client;
    },
  } as unknown as Pool;
}

function isCandidateQuery(query: string): boolean {
  const normalized = query.replace(/\s+/g, ' ').trim().toLowerCase();
  return (
    normalized.includes('from public.scheduled_messages as scheduled') &&
    normalized.includes('contact.is_demo = false') &&
    normalized.includes('order by scheduled.scheduled_for, scheduled.id')
  );
}

function lockedTable(query: string): string | null {
  const normalized = query.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!/\bfor (update|share)\b/.test(normalized)) return null;
  if (normalized.includes('from public.contacts')) return 'contacts';
  if (normalized.includes('from public.visits')) return 'visits';
  if (normalized.includes('from public.scheduled_messages')) {
    return 'scheduled_messages';
  }
  return null;
}

async function createSender(
  provider: FakeChannelProvider,
): Promise<OutboundSender> {
  const channelId = await ensureChannel();

  const sender = new OutboundSender({
    pool,
    channelId,
    provider,
    logger,
    isConnected: () => true,
    onFatal: async () => undefined,
    pollIntervalMs: 20,
    staleSweepIntervalMs: 60_000,
    sleep: async () => undefined,
    random: () => 0,
  });
  senders.push(sender);
  return sender;
}

async function readSchedule(id: string): Promise<ScheduledState | null> {
  const result = await pool.query<ScheduledState>(
    `select
       id,
       status::text as status,
       skip_reason,
       message_id,
       scheduled_for
     from public.scheduled_messages
     where id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

async function readAutomationMessage(
  id: string,
): Promise<AutomationMessageState | null> {
  const result = await pool.query<AutomationMessageState>(
    `select id, body, status::text as status
     from public.messages
     where client_id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

async function waitFor(
  predicate: () => Promise<boolean>,
  timeoutMs = 5_000,
): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Automation message did not reach the expected state.');
}

beforeAll(async () => {
  await pool.query('select 1');
  await ensureChannel();
  const template = await pool.query<{ template: string }>(
    `select template
     from public.automation_messages
     where code = 'M5'::public.automation_code`,
  );
  defaultM5Template = template.rows[0]?.template ?? null;
});

afterEach(async () => {
  await Promise.all(schedulers.splice(0).map((scheduler) => scheduler.stop()));
  await Promise.all(senders.splice(0).map((sender) => sender.stop()));

  if (defaultM5Template !== null) {
    await pool.query(
      `update public.automation_messages
       set template = $1
       where code = 'M5'::public.automation_code`,
      [defaultM5Template],
    );
  }

  const scheduleIds = createdSchedules.splice(0);
  if (scheduleIds.length > 0) {
    await pool.query(
      `delete from public.messages where client_id = any($1::uuid[])`,
      [scheduleIds],
    );
    await pool.query(
      `delete from public.scheduled_messages where id = any($1::uuid[])`,
      [scheduleIds],
    );
  }
  const visitIds = createdVisits.splice(0);
  if (visitIds.length > 0) {
    await pool.query(`delete from public.visits where id = any($1::uuid[])`, [
      visitIds,
    ]);
  }
  const taskIds = createdTasks.splice(0);
  if (taskIds.length > 0) {
    await pool.query(`delete from public.tasks where id = any($1::uuid[])`, [
      taskIds,
    ]);
  }
  const contactIds = createdContacts.splice(0);
  if (contactIds.length > 0) {
    await pool.query(
      `delete from public.conversations where contact_id = any($1::uuid[])`,
      [contactIds],
    );
    await pool.query(`delete from public.contacts where id = any($1::uuid[])`, [
      contactIds,
    ]);
  }
  const savedFileIds = createdSavedFiles.splice(0);
  if (savedFileIds.length > 0) {
    await pool.query(
      `delete from public.saved_files where id = any($1::uuid[])`,
      [savedFileIds],
    );
  }
  const productIds = createdProducts.splice(0);
  if (productIds.length > 0) {
    await pool.query(`delete from public.products where id = any($1::uuid[])`, [
      productIds,
    ]);
  }
  const userIds = createdUsers.splice(0);
  if (userIds.length > 0) {
    await pool.query(`delete from auth.users where id = any($1::uuid[])`, [
      userIds,
    ]);
  }
});

afterAll(async () => {
  if (createdChannels.length > 0) {
    await pool.query(`delete from public.channels where id = any($1::uuid[])`, [
      createdChannels.splice(0),
    ]);
  }
  await pool.end();
});

describe('automation scheduler integration', () => {
  it('runs follow-up processing after the scheduled-message batch', async () => {
    const queries: string[] = [];
    const schedulerPool = observeSchedulerPool((query) => {
      queries.push(query.replace(/\s+/g, ' ').trim().toLowerCase());
    });
    const scheduler = await createScheduler(new Date(), 10, schedulerPool);

    await scheduler.runOnce();

    const scheduledBatchIndex = queries.findIndex((query) =>
      isCandidateQuery(query),
    );
    const followUpIndex = queries.findIndex((query) =>
      query.startsWith('select public.process_follow_ups($1)'),
    );
    const handoffAlertIndex = queries.findIndex((query) =>
      query.startsWith('select public.process_handoff_alerts($1)'),
    );
    expect(scheduledBatchIndex).toBeGreaterThanOrEqual(0);
    expect(followUpIndex).toBeGreaterThan(scheduledBatchIndex);
    expect(handoffAlertIndex).toBeGreaterThan(followUpIndex);
    expect(
      queries.filter((query) =>
        query.startsWith('select public.process_follow_ups($1)'),
      ),
    ).toHaveLength(1);
    expect(
      queries.filter((query) =>
        query.startsWith('select public.process_handoff_alerts($1)'),
      ),
    ).toHaveLength(1);
  });

  it('continues follow-up processing on later ticks after a transaction error', async () => {
    let followUpCalls = 0;
    const schedulerPool = observeSchedulerPool((query) => {
      const normalized = query.replace(/\s+/g, ' ').trim().toLowerCase();
      if (!normalized.startsWith('select public.process_follow_ups($1)')) {
        return;
      }
      followUpCalls += 1;
      if (followUpCalls === 1) {
        throw new Error('Injected follow-up transaction error');
      }
    });
    const scheduler = await createScheduler(new Date(), 10, schedulerPool);

    await scheduler.runOnce();
    await scheduler.runOnce();

    expect(followUpCalls).toBe(2);
  });

  it('creates a cadence step using the injected scheduler time', async () => {
    const anchorAt = new Date('2030-01-01T15:00:00.000Z');
    const now = new Date('2030-01-02T15:00:00.000Z');
    const sellerId = await createSeller();
    const contactId = await createContact();
    await pool.query(
      `update public.contacts
       set stage_id = (
             select id from public.pipeline_stages
             where system_kind = 'negotiating'
           ),
           assignee_kind = 'user',
           assignee_user_id = $2,
           last_outbound_at = $3
       where id = $1`,
      [contactId, sellerId, anchorAt],
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    const task = await pool.query<{
      id: string;
      title: string;
      due_at: Date;
      suggested_message: string;
    }>(
      `select id, title, due_at, suggested_message
       from public.tasks
       where contact_id = $1
         and origin = 'cadence'::public.task_origin`,
      [contactId],
    );
    const template = await pool.query<{ template: string }>(
      `select template
       from public.automation_messages
       where code = 'M9'::public.automation_code`,
    );

    expect(task.rows).toHaveLength(1);
    expect(task.rows[0]).toMatchObject({
      title: 'Follow-up 1 de 3',
      due_at: new Date('2030-01-02T15:00:00.000Z'),
      suggested_message: template.rows[0]?.template,
    });
    createdTasks.push(task.rows[0]!.id);
  });

  it('sends one rendered message and remains idempotent across ticks and schedulers', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);
    await sender.start();

    const first = await createScheduler(now, 1);
    const second = await createScheduler(now, 1);
    await Promise.all([first.runOnce(), second.runOnce()]);

    await waitFor(async () => {
      const message = await readAutomationMessage(scheduledId);
      return message?.status === 'sent';
    });
    await Promise.all([first.runOnce(), second.runOnce()]);

    const schedule = await readSchedule(scheduledId);
    const message = await readAutomationMessage(scheduledId);
    expect(schedule?.status).toBe('sent');
    expect(schedule?.message_id).toBe(message?.id);
    expect(message?.body).toContain('Bom dia, Ana!');
    expect(message?.body).toContain('10h');
    const store = await pool.query<{ store_name: string }>(
      `select store_name from public.store_settings where id = 1`,
    );
    expect(message?.body).toContain(store.rows[0]?.store_name);
    expect(provider.sentMessages).toHaveLength(1);
    const queuedMessages = await pool.query<{ type: string }>(
      `select type::text as type
       from public.messages
       where conversation_id = (
         select conversation_id
         from public.messages
         where id = $1
       )
       order by seq`,
      [schedule?.message_id],
    );
    expect(queuedMessages.rows.map(({ type }) => type)).toEqual(['text']);
  });

  it('queues configured M5 images after the text and does not duplicate them on retry', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const productId = randomUUID();
    const productMediaId = randomUUID();
    const savedFileId = randomUUID();
    await pool.query(
      `insert into public.products (id, brand, model)
       values ($1, 'Automation images', $2)`,
      [productId, `Model ${productId}`],
    );
    createdProducts.push(productId);
    await pool.query(
      `insert into public.product_media (
         id, product_id, storage_path, mime, kind, position
       )
       values ($1, $2, $3, 'image/jpeg', 'image', 0)`,
      [productMediaId, productId, `products/${productId}/image.jpg`],
    );
    await pool.query(
      `insert into public.saved_files (
         id, title, category, kind, storage_path, mime, size_bytes, file_name
       )
       values ($1, 'Automation image', 'catalog', 'file', $2, 'image/jpeg', 100, 'image.jpg')`,
      [savedFileId, `automation/${savedFileId}.jpg`],
    );
    createdSavedFiles.push(savedFileId);
    await pool.query(
      `insert into public.automation_message_media (
         code, position, source_media_id
       )
       values ('M5', 0, $1)`,
      [productMediaId],
    );
    await pool.query(
      `insert into public.automation_message_media (
         code, position, saved_file_id
       )
       values ('M5', 1, $1)`,
      [savedFileId],
    );
    const scheduler = await createScheduler(now, 1);

    await scheduler.runOnce();

    const initialMessages = await pool.query<{
      id: string;
      type: string;
      direction: string;
      sender_kind: string;
      status: string;
      body: string | null;
      caption: string | null;
      media_path: string | null;
      source_media_id: string | null;
      saved_file_id: string | null;
      client_id: string;
    }>(
      `select
         message.id,
         message.type::text as type,
         message.direction::text as direction,
         message.sender_kind::text as sender_kind,
         message.status::text as status,
         message.body,
         message.caption,
         message.media_path,
         message.source_media_id,
         message.saved_file_id,
         message.client_id
       from public.messages as message
       where message.conversation_id = (
         select scheduled.conversation_id
         from public.scheduled_messages as scheduled
         where scheduled.id = $1
       )
       order by message.seq`,
      [scheduledId],
    );
    expect(initialMessages.rows.map(({ type }) => type)).toEqual([
      'text',
      'image',
      'image',
    ]);
    expect(initialMessages.rows.map(({ status }) => status)).toEqual([
      'queued',
      'queued',
      'queued',
    ]);
    expect(
      initialMessages.rows.map(({ direction, sender_kind }) => [
        direction,
        sender_kind,
      ]),
    ).toEqual([
      ['out', 'automation'],
      ['out', 'automation'],
      ['out', 'automation'],
    ]);
    expect(initialMessages.rows[1]).toMatchObject({
      caption: null,
      media_path: null,
      source_media_id: productMediaId,
      saved_file_id: null,
    });
    expect(initialMessages.rows[2]).toMatchObject({
      caption: null,
      media_path: null,
      source_media_id: null,
      saved_file_id: savedFileId,
    });
    const expectedImageClientIds = await pool.query<{ client_id: string }>(
      `select
         md5($1::text || ':img:' || position::text)::uuid::text as client_id
       from public.automation_message_media
       where code = 'M5'
       order by position`,
      [scheduledId],
    );
    expect(
      initialMessages.rows.slice(1).map(({ client_id }) => client_id),
    ).toEqual(expectedImageClientIds.rows.map(({ client_id }) => client_id));

    await pool.query(
      `update public.scheduled_messages
       set status = 'scheduled'::public.scheduled_message_status,
           skip_reason = null
       where id = $1`,
      [scheduledId],
    );
    await scheduler.runOnce();

    const retriedMessages = await pool.query<{ id: string }>(
      `select message.id
       from public.messages as message
       where message.conversation_id = (
         select scheduled.conversation_id
         from public.scheduled_messages as scheduled
         where scheduled.id = $1
       )
       order by message.seq`,
      [scheduledId],
    );
    expect(retriedMessages.rows.map(({ id }) => id)).toEqual(
      initialMessages.rows.map(({ id }) => id),
    );
  });

  it('does not claim legacy M6 scheduled messages', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createLegacyM6Schedule(contactId, visitId, now);
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'scheduled',
    });
    expect(await readAutomationMessage(scheduledId)).toBeNull();
  });

  it('fails queued M5 images when their visit is cancelled', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const productId = randomUUID();
    const [firstMediaId, secondMediaId] = [randomUUID(), randomUUID()];
    await pool.query(
      `insert into public.products (id, brand, model)
       values ($1, 'Automation cancellation', $2)`,
      [productId, `Model ${productId}`],
    );
    createdProducts.push(productId);
    await pool.query(
      `insert into public.product_media (
         id, product_id, storage_path, mime, kind, position
       )
       values
         ($1, $2, $3, 'image/jpeg', 'image', 0),
         ($4, $2, $5, 'image/jpeg', 'image', 1)`,
      [
        firstMediaId,
        productId,
        `products/${productId}/first.jpg`,
        secondMediaId,
        `products/${productId}/second.jpg`,
      ],
    );
    await pool.query(
      `insert into public.automation_message_media (
         code, position, source_media_id
       )
       values ('M5', 0, $1), ('M5', 1, $2)`,
      [firstMediaId, secondMediaId],
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    const queuedMessages = await pool.query<{ type: string; status: string }>(
      `select
         message.type::text as type,
         message.status::text as status
       from public.messages as message
       where message.conversation_id = (
         select scheduled.conversation_id
         from public.scheduled_messages as scheduled
         where scheduled.id = $1
       )
       order by message.seq`,
      [scheduledId],
    );
    expect(queuedMessages.rows).toEqual([
      { type: 'text', status: 'queued' },
      { type: 'image', status: 'queued' },
      { type: 'image', status: 'queued' },
    ]);

    await pool.query(
      `update public.visits
       set status = 'cancelled'::public.visit_status
       where id = $1`,
      [visitId],
    );
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);
    let imagesFailedBeforeTextFailure = false;
    const senderWithFailureHook = sender as unknown as {
      recordFailure: (...args: unknown[]) => Promise<void>;
    };
    const recordFailure = senderWithFailureHook.recordFailure.bind(sender);
    senderWithFailureHook.recordFailure = async (...args: unknown[]) => {
      const imageStatuses = await pool.query<{ status: string }>(
        `select message.status::text as status
         from public.messages as message
         where message.conversation_id = (
           select scheduled.conversation_id
           from public.scheduled_messages as scheduled
           where scheduled.id = $1
         )
           and message.type = 'image'
         order by message.seq`,
        [scheduledId],
      );
      imagesFailedBeforeTextFailure =
        imageStatuses.rows.length === 2 &&
        imageStatuses.rows.every(({ status }) => status === 'failed');
      await recordFailure(...args);
    };

    await sender.start();
    await waitFor(async () => {
      const { rows } = await pool.query<{ status: string }>(
        `select message.status::text as status
         from public.messages as message
         where message.conversation_id = (
           select scheduled.conversation_id
           from public.scheduled_messages as scheduled
           where scheduled.id = $1
         )
         order by message.seq`,
        [scheduledId],
      );
      return (
        rows.length === 3 && rows.every(({ status }) => status === 'failed')
      );
    });

    const failedMessages = await pool.query<{
      type: string;
      status: string;
      error: string | null;
      next_attempt_at: Date | null;
    }>(
      `select
         message.type::text as type,
         message.status::text as status,
         message.error,
         message.next_attempt_at
       from public.messages as message
       where message.conversation_id = (
         select scheduled.conversation_id
         from public.scheduled_messages as scheduled
         where scheduled.id = $1
       )
       order by message.seq`,
      [scheduledId],
    );
    expect(
      failedMessages.rows.map(({ type, status, error, next_attempt_at }) => [
        type,
        status,
        error,
        next_attempt_at,
      ]),
    ).toEqual([
      ['text', 'failed', 'visit_changed', null],
      ['image', 'failed', 'visit_changed', null],
      ['image', 'failed', 'visit_changed', null],
    ]);
    expect(imagesFailedBeforeTextFailure).toBe(true);
    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'cancelled',
      skip_reason: 'visit_changed',
    });
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('skips when a user message already uses the scheduled client id', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const channelId = await ensureChannel();
    const conversation = await pool.query<{ id: string }>(
      `insert into public.conversations (channel_id, contact_id, inbox)
       values ($1, $2, 'sales')
       returning id`,
      [channelId, contactId],
    );
    await pool.query(
      `insert into public.messages (
         channel_id,
         conversation_id,
         direction,
         sender_kind,
         type,
         body,
         client_id,
         status
       )
       values ($1, $2, 'out', 'user', 'text', 'Existing user message', $3, 'queued')`,
      [channelId, conversation.rows[0]!.id, scheduledId],
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    const state = await readSchedule(scheduledId);
    const message = await pool.query<{
      id: string;
      sender_kind: string;
      status: string;
      body: string;
    }>(
      `select id, sender_kind::text as sender_kind, status::text as status, body
       from public.messages
       where client_id = $1`,
      [scheduledId],
    );
    expect(state?.status).toBe('skipped');
    expect(state?.skip_reason).toBe('client_id_conflict');
    expect(state?.message_id).toBeNull();
    expect(message.rows[0]).toMatchObject({
      sender_kind: 'user',
      status: 'queued',
      body: 'Existing user message',
    });
  });

  it('fails and cancels an automation message when its visit was cancelled', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    await queueAutomationMessage(scheduledId);
    await pool.query(
      `update public.visits
       set status = 'cancelled'::public.visit_status
       where id = $1`,
      [visitId],
    );
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);

    await sender.start();
    await waitFor(async () => {
      const message = await readAutomationMessage(scheduledId);
      return message?.status === 'failed';
    });

    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'cancelled',
      skip_reason: 'visit_changed',
    });
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('fails and cancels an automation message when its visit was rescheduled', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    await queueAutomationMessage(scheduledId);
    await pool.query(
      `update public.visits
       set status = 'rescheduled'::public.visit_status
       where id = $1`,
      [visitId],
    );
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);

    await sender.start();
    await waitFor(async () => {
      const message = await readAutomationMessage(scheduledId);
      return message?.status === 'failed';
    });

    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'cancelled',
      skip_reason: 'visit_changed',
    });
    expect(provider.sentMessages).toHaveLength(0);
  });

  it('sends a queued automation message when its visit is still scheduled', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    await queueAutomationMessage(scheduledId);
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);

    await sender.start();
    await waitFor(async () => {
      const message = await readAutomationMessage(scheduledId);
      return message?.status === 'sent';
    });

    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'sent',
      skip_reason: null,
    });
    expect(provider.sentMessages).toHaveLength(1);
  });

  it('defers after closing and records the opening time and reason', async () => {
    const dayKey = nextWeekday(zonedLocalDayKey(new Date(), TIMEZONE), true);
    const now = zonedLocalTimeToDate(dayKey, '18:30', TIMEZONE);
    const startsAt = zonedLocalTimeToDate(nextDay(dayKey), '10:00', TIMEZONE);
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    const state = await readSchedule(scheduledId);
    expect(state?.status).toBe('scheduled');
    expect(state?.skip_reason).toBe('deferred:outside_opening_hours');
    expect(state?.scheduled_for).toEqual(
      zonedLocalTimeToDate(nextDay(dayKey), '08:00', TIMEZONE),
    );
  });

  it('skips an opted-out contact with the send-time reason', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact({ optOut: true });
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    const state = await readSchedule(scheduledId);
    expect(state?.status).toBe('skipped');
    expect(state?.skip_reason).toBe('opt_out');
    expect(await readAutomationMessage(scheduledId)).toBeNull();
  });

  it('never sends unresolved or unknown template placeholders literally', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact({ name: null });
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const provider = new FakeChannelProvider(0, true);
    const sender = await createSender(provider);
    await sender.start();
    await pool.query(
      `update public.automation_messages
       set template = 'Bom dia, {name}. Modelo {model}; loja {store_name}; visita às {time}. {custom}'
       where code = 'M5'::public.automation_code`,
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();
    await waitFor(async () => {
      const message = await readAutomationMessage(scheduledId);
      return message?.status === 'sent';
    });

    const message = await readAutomationMessage(scheduledId);
    expect(message?.body).not.toMatch(/\{[^{}]*\}/);
    const sentContent = provider.sentMessages[0]?.content;
    expect(sentContent).toMatchObject({ type: 'text' });
    if (sentContent?.type === 'text') {
      expect(sentContent.text).not.toMatch(/\{[^{}]*\}/);
    }
  });

  it('skips a rendered message with no literal text', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact({ name: null });
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    await pool.query(
      `update public.automation_messages
       set template = ' {name} {model} '
       where code = 'M5'::public.automation_code`,
    );
    const scheduler = await createScheduler(now);

    await scheduler.runOnce();

    expect(await readSchedule(scheduledId)).toMatchObject({
      status: 'skipped',
      skip_reason: 'empty_message',
    });
    expect(await readAutomationMessage(scheduledId)).toBeNull();
  });

  it('does not send or fail a row canceled after candidate selection', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    let canceled = false;
    const schedulerPool = observeSchedulerPool(async (query, rows) => {
      if (canceled || !isCandidateQuery(query)) return;
      const candidate = rows[0] as { id: string } | undefined;
      if (candidate?.id !== scheduledId) return;
      canceled = true;
      await pool.query(
        `update public.scheduled_messages
         set status = 'cancelled'::public.scheduled_message_status,
             skip_reason = 'visit_cancelled'
         where id = $1`,
        [scheduledId],
      );
    });
    const scheduler = await createScheduler(now, 1, schedulerPool);

    await scheduler.runOnce();

    const state = await readSchedule(scheduledId);
    expect(canceled).toBe(true);
    expect(state?.status).toBe('cancelled');
    expect(state?.skip_reason).toBe('visit_cancelled');
    expect(await readAutomationMessage(scheduledId)).toBeNull();
  });

  it('does not send or fail a row replanned after candidate selection', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const replannedFor = new Date(now.getTime() + 60_000);
    let replanned = false;
    const schedulerPool = observeSchedulerPool(async (query, rows) => {
      if (replanned || !isCandidateQuery(query)) return;
      const candidate = rows[0] as { id: string } | undefined;
      if (candidate?.id !== scheduledId) return;
      replanned = true;
      await pool.query(
        `update public.scheduled_messages
         set scheduled_for = $2
         where id = $1`,
        [scheduledId, replannedFor],
      );
    });
    const scheduler = await createScheduler(now, 1, schedulerPool);

    await scheduler.runOnce();

    const state = await readSchedule(scheduledId);
    expect(replanned).toBe(true);
    expect(state?.status).toBe('scheduled');
    expect(state?.scheduled_for).toEqual(replannedFor);
    expect(await readAutomationMessage(scheduledId)).toBeNull();
  });

  it('locks contacts, visits, then scheduled rows during processing and failure marking', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const lockOrder: string[] = [];
    let injectedFailures = 0;
    const schedulerPool = observeSchedulerPool((query) => {
      const locked = lockedTable(query);
      if (locked) lockOrder.push(locked);

      const normalized = query.replace(/\s+/g, ' ').trim().toLowerCase();
      if (
        normalized.includes('from public.conversations') &&
        normalized.includes('where channel_id = $1') &&
        normalized.includes('contact_id = $2')
      ) {
        injectedFailures += 1;
        throw new Error('Injected automation scheduler test failure');
      }
    });
    const scheduler = await createScheduler(now, 1, schedulerPool);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await scheduler.runOnce();
    }

    expect(injectedFailures).toBe(5);
    const state = await readSchedule(scheduledId);
    expect(state?.status).toBe('failed');
    expect(state?.skip_reason).toBe('error');
    expect(lockOrder).toEqual(
      Array.from({ length: 6 }, () => [
        'contacts',
        'visits',
        'scheduled_messages',
      ]).flat(),
    );
  });

  it('stops without processing due rows after graceful shutdown', async () => {
    const { now, startsAt } = visitTimes();
    const sellerId = await createSeller();
    const contactId = await createContact();
    const visitId = await createVisit(contactId, sellerId, startsAt);
    const scheduledId = await createScheduledMessage(
      contactId,
      visitId,
      'M5',
      now,
    );
    const scheduler = await createScheduler(now);

    scheduler.start();
    await scheduler.stop();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect((await readSchedule(scheduledId))?.status).toBe('scheduled');
  });
});
