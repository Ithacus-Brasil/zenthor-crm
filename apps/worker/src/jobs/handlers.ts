import type { JobHandler } from './runner.js';
import { handleMediaDownload } from './media-download.js';

export const handlers: Record<string, JobHandler> = {
  'system.ping': async (job, { logger }) => {
    logger.info({ jobId: job.id, payload: job.payload }, 'system.ping handled');
  },
  'media.download': handleMediaDownload,
};
