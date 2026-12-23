import type { JobHandler } from './runner.js';
import { z } from 'zod';
import { handleMediaDownload } from './media-download.js';
import { handleMediaPurge } from './media-purge.js';
import { handleMessageEdit } from './message-edit.js';
import {
  handleMessageReaction,
  handleMessageRevoke,
} from './message-actions.js';
import { handleAiReply } from './ai-reply.js';
import { createFollowUpDraftHandler } from './follow-up-draft.js';

const backInStockPayloadSchema = z.object({
  variant_id: z.string().uuid(),
});

const handleBackInStock: JobHandler = async (job, { logger, pool }) => {
  const payload = backInStockPayloadSchema.safeParse(job.payload);
  if (!payload.success) {
    throw new Error('Invalid inventory.back_in_stock payload.');
  }

  const { rows } = await pool.query<{ counts: Record<string, number> }>(
    'select public.process_back_in_stock($1, $2) as counts',
    [payload.data.variant_id, job.id],
  );
  const counts = rows[0]?.counts ?? {};
  logger.info({ counts }, 'inventory.back_in_stock handled');
};

export const handlers: Record<string, JobHandler> = {
  'system.ping': async (job, { logger }) => {
    logger.info({ jobId: job.id }, 'system.ping handled');
  },
  'media.download': handleMediaDownload,
  'media.purge': handleMediaPurge,
  'message.edit': handleMessageEdit,
  'message.revoke': handleMessageRevoke,
  'message.react': handleMessageReaction,
  'ai.reply': handleAiReply,
  'ai.follow_up_draft': createFollowUpDraftHandler(),
  'inventory.back_in_stock': handleBackInStock,
};
