import { resolveRecipientJid } from '../outbound/sender.js';
import {
  downloadPrivateInventoryMedia,
  downloadPrivateMedia,
  downloadPrivateSavedFile,
} from '../outbound/media.js';
import type { OutboundMessageEdit } from '../channel/types.js';
import type { JobHandler } from './runner.js';

type MessageEditPayload = {
  message_id: string;
  body?: string;
  caption?: string;
  type?: string;
};

type MessageEditRow = {
  provider_message_id: string | null;
  type: string;
  body: string | null;
  caption: string | null;
  deleted_at: Date | string | null;
  media_path: string | null;
  media_mime: string | null;
  media_size: number | string | null;
  media_duration_s: number | string | null;
  media_file_name: string | null;
  source_media_path: string | null;
  saved_file_path: string | null;
  wa_jid: string | null;
  phone_e164: string | null;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const handleMessageEdit: JobHandler = async (
  job,
  { logger, pool, provider, config },
) => {
  const payload = job.payload as Partial<MessageEditPayload>;
  const messageId = payload.message_id;
  if (typeof messageId !== 'string' || messageId.length === 0) {
    throw new Error('Invalid message.edit payload.');
  }

  try {
    const { rows } = await pool.query<MessageEditRow>(
      `select
         message.provider_message_id,
         message.type::text as type,
         message.body,
         message.caption,
         message.deleted_at,
         message.media_path,
         message.media_mime,
         message.media_size,
         message.media_duration_s,
         message.media_file_name,
         source_media.storage_path as source_media_path,
         saved_file.storage_path as saved_file_path,
         contact.wa_jid,
         contact.phone_e164
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       join public.contacts as contact
         on contact.id = conversation.contact_id
       left join public.product_media as source_media
         on source_media.id = message.source_media_id
       left join public.saved_files as saved_file
         on saved_file.id = message.saved_file_id
       where message.id = $1
         and message.direction = 'out'
         and message.sender_kind in ('user', 'ai', 'automation')`,
      [messageId],
    );
    const message = rows[0];
    if (!message || message.deleted_at !== null) {
      logger.info(
        { jobId: job.id, messageId },
        'Skipping deleted message edit',
      );
      return;
    }
    if (!message.provider_message_id) {
      throw new Error('Outbound message has no provider message id.');
    }

    let edit: OutboundMessageEdit;
    if (message.type === 'text') {
      if (typeof payload.caption === 'string') {
        throw new Error('Text message edit cannot include a caption.');
      }
      if (typeof payload.body === 'string' && payload.body !== message.body) {
        logger.info(
          { jobId: job.id, messageId },
          'Skipping superseded message edit',
        );
        return;
      }
      const body =
        typeof payload.body === 'string' ? payload.body : message.body;
      if (body === null) throw new Error('Outbound message has no body.');
      edit = { type: 'text', body };
    } else if (['image', 'video', 'document'].includes(message.type)) {
      if (typeof payload.body === 'string') {
        throw new Error('Media message edit cannot include a body.');
      }
      if (payload.type !== undefined && payload.type !== message.type) {
        logger.info(
          { jobId: job.id, messageId },
          'Skipping superseded message edit',
        );
        return;
      }
      if (
        typeof payload.caption === 'string' &&
        payload.caption !== message.caption
      ) {
        logger.info(
          { jobId: job.id, messageId },
          'Skipping superseded message edit',
        );
        return;
      }
      const caption =
        typeof payload.caption === 'string' ? payload.caption : message.caption;
      if (caption === null) {
        throw new Error('Outbound media message has no caption.');
      }
      if (
        (!message.media_path &&
          !message.source_media_path &&
          !message.saved_file_path) ||
        !message.media_mime
      ) {
        throw new Error('Outbound media message has no stored media.');
      }
      if (!config?.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
        throw new Error('Outbound media storage is not configured.');
      }
      const mediaPath =
        message.media_path ??
        message.source_media_path ??
        message.saved_file_path;
      let buffer: Buffer;
      if (message.media_path) {
        const mediaOwnerConversationId = message.media_path.split('/')[0];
        if (!mediaOwnerConversationId) {
          throw new Error(
            'Outbound media message has an invalid storage path.',
          );
        }
        buffer = await downloadPrivateMedia({
          supabaseUrl: config.SUPABASE_URL,
          serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
          conversationId: mediaOwnerConversationId,
          mediaPath: message.media_path,
          mediaSize: message.media_size,
        });
      } else if (message.source_media_path) {
        buffer = await downloadPrivateInventoryMedia({
          supabaseUrl: config.SUPABASE_URL,
          serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
          storagePath: message.source_media_path,
          mediaSize: message.media_size,
        });
      } else if (message.saved_file_path) {
        buffer = await downloadPrivateSavedFile({
          supabaseUrl: config.SUPABASE_URL,
          serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
          storagePath: message.saved_file_path,
          mediaSize: message.media_size,
        });
      } else {
        throw new Error('Outbound media message has no stored media.');
      }
      if (message.type === 'image') {
        edit = {
          type: 'image',
          caption,
          buffer,
          mimeType: message.media_mime,
        };
      } else if (message.type === 'video') {
        const seconds =
          message.media_duration_s === null
            ? undefined
            : Number(message.media_duration_s);
        edit = {
          type: 'video',
          caption,
          buffer,
          mimeType: message.media_mime,
          ...(seconds !== undefined && Number.isFinite(seconds)
            ? { seconds }
            : {}),
        };
      } else {
        edit = {
          type: 'document',
          caption,
          buffer,
          mimeType: message.media_mime,
          fileName:
            message.media_file_name ??
            mediaPath?.split('/').at(-1) ??
            'document',
        };
      }
    } else {
      throw new Error('Outbound message type cannot be edited.');
    }
    if (!provider) throw new Error('Channel provider is not ready.');

    const recipient = resolveRecipientJid(message.wa_jid, message.phone_e164);
    if (!recipient) throw new Error('Outbound message has no recipient JID.');

    await provider.editMessage(recipient, message.provider_message_id, edit);
  } catch (error) {
    if (job.attempts >= job.max_attempts) {
      try {
        await pool.query(
          `update public.messages
           set error = 'edit_failed'
           where id = $1
             and deleted_at is null`,
          [messageId],
        );
      } catch (updateError) {
        logger.error(
          { err: updateError, messageId },
          'Unable to mark exhausted message edit as failed',
        );
      }
    }
    throw new Error(errorMessage(error), { cause: error });
  }
};
