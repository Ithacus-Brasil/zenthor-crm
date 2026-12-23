import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { enqueueJob } from '../jobs/enqueue.js';
import type {
  HistoryBatch,
  InboundMessage,
  InboundMessageEdit,
  InboundMessageRevoke,
  StatusUpdate,
} from '../channel/types.js';

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];
export const AI_REPLY_MESSAGE_TYPES = new Set<InboundMessage['type']>([
  'text',
  'image',
  'audio',
  'video',
  'document',
  'location',
]);

export type InboundProcessorOptions = {
  pool: Pool;
  channelId: string;
  logger: Logger;
  aiDebounceMs?: number;
  retryDelaysMs?: number[];
  sleep?: (delayMs: number) => Promise<void>;
};

type IngestResult = {
  message_id: string;
  conversation_id: string;
  contact_id: string;
  inserted: boolean;
};

function retryLogPayload(
  payload:
    InboundMessage | InboundMessageEdit | InboundMessageRevoke | StatusUpdate,
): Record<string, unknown> {
  if ('status' in payload) {
    return {
      providerMessageId: payload.providerMessageId,
      status: payload.status,
    };
  }

  if (!('type' in payload)) {
    return { providerMessageId: payload.providerMessageId };
  }

  return {
    providerMessageId: payload.providerMessageId,
    type: payload.type,
    fromMe: payload.fromMe,
    timestamp: payload.timestamp.toISOString(),
    ...(payload.media
      ? {
          media: {
            mime: payload.media.mime,
            size: payload.media.size,
          },
        }
      : {}),
  };
}

export class InboundProcessor {
  private chain: Promise<void> = Promise.resolve();
  private queuedOperations = 0;
  private aborted = false;
  private fatalFlush = false;
  private cancelRetrySleep: (() => void) | null = null;
  private readonly retryDelaysMs: number[];
  private readonly sleep: (delayMs: number) => Promise<void>;

  constructor(private readonly options: InboundProcessorOptions) {
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.sleep =
      options.sleep ??
      ((delayMs) =>
        new Promise((resolve) => {
          setTimeout(resolve, delayMs);
        }));
  }

  handle(message: InboundMessage): Promise<void> {
    return this.enqueue(async () => {
      await this.withRetries(() => this.ingest(message, false), message);
    });
  }

  handleStatusUpdate(update: StatusUpdate): Promise<void> {
    return this.enqueue(async () => {
      await this.withRetries(() => {
        if (update.status === 'error') {
          return this.options.pool.query(
            `select public.fail_outbound_ack(
                $1::uuid,
                $2::text
              )`,
            [this.options.channelId, update.providerMessageId],
          );
        }
        return this.options.pool.query(
          `select public.apply_message_status(
              $1::uuid,
              $2::text,
              $3::public.message_status
            )`,
          [this.options.channelId, update.providerMessageId, update.status],
        );
      }, update);
    });
  }

  handleEdit(edit: InboundMessageEdit): Promise<void> {
    return this.enqueue(async () => {
      const { rows } = (await this.withRetries(
        () =>
          this.options.pool.query(
            `with target as materialized (
               select
                 message.id,
                 message.body,
                 message.caption,
                 message.edited_body_history
               from public.messages as message
               join public.conversations as conversation
                 on conversation.id = message.conversation_id
               join public.contacts as contact
                 on contact.id = conversation.contact_id
               where message.channel_id = $1
                 and message.provider_message_id = $2
                 and (
                   contact.wa_jid = $3
                   or contact.phone_e164 = $4
                 )
                 and message.direction = case
                   when $5::boolean
                     then 'out'::public.message_direction
                   else 'in'::public.message_direction
                 end
                 and message.sender_kind <> 'system'
               for update of message
             )
             update public.messages as message
             set
               edited_body_history = message.edited_body_history
                 || pg_catalog.jsonb_build_array(
                   pg_catalog.jsonb_build_object(
                     'body',
                     message.body,
                     'caption',
                     message.caption,
                     'new_body',
                     coalesce($6::text, $7::text),
                     'source',
                     'whatsapp',
                     'edited_at',
                     pg_catalog.now()
                   )
               ),
               body = case
                 when $6::text is null then message.body
                 else $6
               end,
               caption = case
                 when $7::text is null then message.caption
                 else $7
               end,
               edited_at = pg_catalog.now()
             from target
             where message.id = target.id
               and not (
                 $5::boolean
                 and exists (
                   select 1
                   from (values ($6::text), ($7::text)) as incoming(value)
                   where incoming.value is not null
                     and (
                       incoming.value = target.body
                       or incoming.value = target.caption
                       or exists (
                         select 1
                         from pg_catalog.jsonb_array_elements(
                           coalesce(target.edited_body_history, '[]'::jsonb)
                         ) as history(entry)
                         where history.entry ->> 'source' = 'crm'
                           and history.entry ->> 'new_body' = incoming.value
                           and (history.entry ->> 'edited_at')::timestamptz
                             >= pg_catalog.now() - interval '2 minutes'
                       )
                     )
                 )
               )
             returning message.id`,
            [
              this.options.channelId,
              edit.providerMessageId,
              edit.chatJid,
              edit.phoneE164,
              edit.fromMe,
              edit.body,
              edit.caption,
            ],
          ),
        edit,
      )) ?? { rows: [] };

      if (rows.length === 0) {
        this.options.logger.debug(
          {
            channelId: this.options.channelId,
            providerMessageId: edit.providerMessageId,
          },
          'Ignoring unmatched WhatsApp message edit',
        );
      }
    });
  }

  handleRevoke(revoke: InboundMessageRevoke): Promise<void> {
    return this.enqueue(async () => {
      await this.withRetries(
        () =>
          this.options.pool.query(
            `select public.apply_whatsapp_message_revoke(
               $1::uuid,
               $2::text,
               $3::text,
               $4::text,
               $5::boolean
             )`,
            [
              this.options.channelId,
              revoke.providerMessageId,
              revoke.chatJid,
              revoke.phoneE164,
              revoke.fromMe,
            ],
          ),
        revoke,
      );
    });
  }

  handleHistory(batch: HistoryBatch): Promise<void> {
    return this.enqueue(async () => {
      let imported = 0;
      let duplicates = 0;
      let skipped = 0;

      const orderedMessages = [...batch.messages].sort(
        (left, right) => left.timestamp.getTime() - right.timestamp.getTime(),
      );
      for (const message of orderedMessages) {
        const result = await this.withRetries(
          () => this.ingest(message, true),
          message,
        );
        if (!result) {
          skipped += 1;
        } else if (result.inserted) {
          imported += 1;
        } else {
          duplicates += 1;
        }
      }

      await this.withRetries(() =>
        this.options.pool.query(
          'select public.apply_history_contacts($1::uuid, $2::jsonb)',
          [this.options.channelId, JSON.stringify(batch.contacts)],
        ),
      );
      await this.withRetries(() =>
        this.options.pool.query(
          'select public.apply_history_unread($1::uuid, $2::jsonb)',
          [this.options.channelId, JSON.stringify(batch.chats)],
        ),
      );

      this.options.logger.info(
        { imported, duplicates, skipped },
        'WhatsApp history batch processed',
      );
    });
  }

  async flush(): Promise<void> {
    await this.chain;
  }

  async flushOnce(timeoutMs: number): Promise<boolean> {
    if (this.aborted) return false;
    this.fatalFlush = true;
    this.cancelRetrySleep?.();
    const deadline = Date.now() + timeoutMs;

    while (true) {
      const chain = this.chain;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) return false;

      let timeout: NodeJS.Timeout | null = null;
      const flushed = await Promise.race([
        chain.then(() => true),
        new Promise<boolean>((resolve) => {
          timeout = setTimeout(() => resolve(false), remainingMs);
        }),
      ]);
      if (timeout) clearTimeout(timeout);
      if (!flushed) return false;
      if (chain === this.chain && this.queuedOperations === 0) return true;
    }
  }

  abort(): number {
    if (this.aborted) return 0;
    this.aborted = true;
    this.cancelRetrySleep?.();
    const dropped = this.queuedOperations;
    this.queuedOperations = 0;
    return dropped;
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    if (this.aborted) return Promise.resolve();
    this.queuedOperations += 1;
    const next = this.chain
      .then(async () => {
        if (this.aborted) return;
        this.queuedOperations -= 1;
        await operation();
      })
      .catch((error: unknown) => {
        this.options.logger.error(
          { err: error },
          'Unexpected inbound queue failure',
        );
      });
    this.chain = next;
    return next;
  }

  private async withRetries<T>(
    operation: () => Promise<T>,
    payload?:
      InboundMessage | InboundMessageEdit | InboundMessageRevoke | StatusUpdate,
  ): Promise<T | undefined> {
    for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (this.fatalFlush || attempt === this.retryDelaysMs.length) {
          this.options.logger.error(
            payload
              ? { err: error, message: retryLogPayload(payload) }
              : { err: error },
            'Unable to process inbound WhatsApp event after retries',
          );
          return undefined;
        }
        await this.waitForRetry(this.retryDelaysMs[attempt]!);
        if (this.fatalFlush) return undefined;
      }
    }
    return undefined;
  }

  private async waitForRetry(delayMs: number): Promise<void> {
    if (this.fatalFlush) return;

    let cancel!: () => void;
    const interrupted = new Promise<void>((resolve) => {
      cancel = resolve;
    });
    const sleep = this.sleep(delayMs);
    this.cancelRetrySleep = cancel;
    await Promise.race([sleep, interrupted]);
    if (this.cancelRetrySleep === cancel) this.cancelRetrySleep = null;
  }

  private async ingest(
    message: InboundMessage,
    isImport: boolean,
  ): Promise<IngestResult> {
    const client = await this.options.pool.connect();
    try {
      await client.query('begin');
      const { rows } = await client.query<IngestResult>(
        `select message_id, conversation_id, contact_id, inserted
         from public.ingest_inbound_message(
           $1::uuid,
           $2::jsonb,
           $3::boolean
         )`,
        [this.options.channelId, JSON.stringify(message), isImport],
      );
      const result = rows[0];
      if (!result) throw new Error('ingest_inbound_message returned no row');

      const fileName = message.media?.fileName?.trim().slice(0, 255);
      if (fileName) {
        await client.query(
          `update public.messages
           set media_file_name = coalesce(media_file_name, $2)
           where id = $1`,
          [result.message_id, fileName],
        );
      }

      if (result.inserted && message.media && !isImport) {
        await enqueueJob(client, {
          type: 'media.download',
          payload: {
            messageId: result.message_id,
            ref: message.media.ref,
            mime: message.media.mime,
          },
          idempotencyKey: `media:${result.message_id}`,
        });
      }
      if (
        result.inserted &&
        !isImport &&
        !message.fromMe &&
        AI_REPLY_MESSAGE_TYPES.has(message.type)
      ) {
        const { rows: eligibilityRows } = await client.query<{
          eligible: boolean;
        }>(
          `select exists (
             select 1
             from public.ai_settings as settings
             join public.conversations as conversation
               on conversation.id = $1
             join public.contacts as contact
               on contact.id = conversation.contact_id
             where settings.id = 1
               and settings.enabled
               and not conversation.ai_paused
               and conversation.inbox = 'sales'::public.inbox_kind
               and contact.assignee_kind <> 'user'::public.assignee_kind
               and not contact.opt_out
           ) as eligible`,
          [result.conversation_id],
        );

        if (eligibilityRows[0]?.eligible) {
          await enqueueJob(client, {
            type: 'ai.reply',
            payload: {
              conversationId: result.conversation_id,
              messageId: result.message_id,
            },
            runAt: new Date(Date.now() + (this.options.aiDebounceMs ?? 8000)),
            idempotencyKey: `ai-reply:${result.message_id}`,
          });
        }
      }
      await client.query('commit');
      return result;
    } catch (error) {
      try {
        await client.query('rollback');
      } catch {
        this.options.logger.warn(
          { channelId: this.options.channelId },
          'Unable to roll back inbound message transaction',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
