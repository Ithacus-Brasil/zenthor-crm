import type { JobHandler } from './runner.js';
import { handleMediaDownload } from './media-download.js';
import { handleMessageEdit } from './message-edit.js';
import { handleAiReply } from './ai-reply.js';

export const handlers: Record<string, JobHandler> = {
  'system.ping': async (job, { logger }) => {
    logger.info({ jobId: job.id }, 'system.ping handled');
  },
  'media.download': handleMediaDownload,
  'message.edit': handleMessageEdit,
  'ai.reply': handleAiReply,
};
