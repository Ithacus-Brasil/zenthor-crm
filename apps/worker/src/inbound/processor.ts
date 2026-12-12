import type { Logger } from 'pino';
import type { Pool } from 'pg';
import { enqueueJob } from '../jobs/enqueue.js';
import type { InboundMessage, StatusUpdate } from '../channel/types.js';

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];

export type InboundProcessorOptions = {
  pool: Pool;
  channelId: string;
  logger: Logger;
  retryDelaysMs?: number[];
  sleep?: (delayMs: number) => Promise<void>;
};

type IngestResult = {
  message_id: string;
  inserted: boolean;
};

function retryLogPayload(
  payload: InboundMessage | StatusUpdate,
): InboundMessage | StatusUpdate {
  if (!('media' in payload) || !payload.media) return payload;
  return {
    ...payload,
    media: {
      mime: payload.media.mime,
      size: payload.media.size,
      fileName: payload.media.fileName,
    },
  };
}

export class InboundProcessor {
  private chain: Promise<void> = Promise.resolve();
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
    return this.enqueue(() => this.ingest(message), message);
  }

  handleStatusUpdate(update: StatusUpdate): Promise<void> {
    return this.enqueue(async () => {
      await this.options.pool.query(
        `select public.apply_message_status(
          $1::uuid,
          $2::text,
          $3::public.message_status
        )`,
        [this.options.channelId, update.providerMessageId, update.status],
      );
    }, update);
  }

  async flush(): Promise<void> {
    await this.chain;
  }

  private enqueue(
    operation: () => Promise<void>,
    payload: InboundMessage | StatusUpdate,
  ): Promise<void> {
    const next = this.chain.then(async () => {
      for (
        let attempt = 0;
        attempt <= this.retryDelaysMs.length;
        attempt += 1
      ) {
        try {
          await operation();
          return;
        } catch (error) {
          if (attempt === this.retryDelaysMs.length) {
            this.options.logger.error(
              { err: error, message: retryLogPayload(payload) },
              'Unable to process inbound WhatsApp event after retries',
            );
            return;
          }
          await this.sleep(this.retryDelaysMs[attempt]!);
        }
      }
    });
    this.chain = next;
    return next;
  }

  private async ingest(message: InboundMessage): Promise<void> {
    const client = await this.options.pool.connect();
    try {
      await client.query('begin');
      const { rows } = await client.query<IngestResult>(
        `select message_id, inserted
         from public.ingest_inbound_message($1::uuid, $2::jsonb)`,
        [this.options.channelId, JSON.stringify(message)],
      );
      const result = rows[0];
      if (!result) throw new Error('ingest_inbound_message returned no row');

      if (result.inserted && message.media) {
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
      await client.query('commit');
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
