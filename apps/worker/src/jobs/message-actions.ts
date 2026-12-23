import { resolveRecipientJid } from '../outbound/sender.js';
import type { JobHandler } from './runner.js';

type MessageActionPayload = {
  message_id: string;
};

type MessageActionRow = {
  provider_message_id: string | null;
  direction: 'in' | 'out';
  type: string;
  sender_kind: string;
  deleted_at: Date | string | null;
  wa_jid: string | null;
  phone_e164: string | null;
};

function messageIdFrom(job: Parameters<JobHandler>[0]): string {
  const payload = job.payload as Partial<MessageActionPayload>;
  if (
    typeof payload.message_id !== 'string' ||
    payload.message_id.length === 0
  ) {
    throw new Error(`Invalid ${job.type} payload.`);
  }
  return payload.message_id;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const handleMessageRevoke: JobHandler = async (
  job,
  { logger, pool, provider },
) => {
  const messageId = messageIdFrom(job);
  try {
    const { rows } = await pool.query<MessageActionRow>(
      `select
         message.provider_message_id,
         message.direction::text as direction,
         message.type::text as type,
         message.sender_kind::text as sender_kind,
         message.deleted_at,
         contact.wa_jid,
         contact.phone_e164
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       join public.contacts as contact
         on contact.id = conversation.contact_id
       where message.id = $1`,
      [messageId],
    );
    const message = rows[0];
    if (!message || message.deleted_at === null) {
      logger.info(
        { jobId: job.id, messageId },
        'Skipping revoke for a message that is not deleted',
      );
      return;
    }
    if (!message.provider_message_id) {
      throw new Error('Deleted message has no provider message id.');
    }
    if (!provider) throw new Error('Channel provider is not ready.');

    const recipient = resolveRecipientJid(message.wa_jid, message.phone_e164);
    if (!recipient) throw new Error('Deleted message has no recipient JID.');

    await provider.deleteMessage(recipient, message.provider_message_id);
  } catch (error) {
    if (job.attempts >= job.max_attempts) {
      try {
        await pool.query(
          `update public.messages
           set error = 'delete_failed'
           where id = $1
             and deleted_at is not null`,
          [messageId],
        );
      } catch (updateError) {
        logger.error(
          { err: updateError, messageId },
          'Unable to mark exhausted message revoke as failed',
        );
      }
    }
    throw new Error(errorMessage(error), { cause: error });
  }
};

export const handleMessageReaction: JobHandler = async (
  job,
  { logger, pool, provider },
) => {
  const messageId = messageIdFrom(job);
  const payload = job.payload as { message_id?: unknown; emoji?: unknown };
  if (typeof payload.emoji !== 'string') {
    throw new Error('Invalid message.react payload.');
  }

  const { rows } = await pool.query<MessageActionRow>(
    `select
       message.provider_message_id,
       message.direction::text as direction,
       message.type::text as type,
       message.sender_kind::text as sender_kind,
       message.deleted_at,
       contact.wa_jid,
       contact.phone_e164
     from public.messages as message
     join public.conversations as conversation
       on conversation.id = message.conversation_id
     join public.contacts as contact
       on contact.id = conversation.contact_id
     where message.id = $1`,
    [messageId],
  );
  const message = rows[0];
  if (
    !message ||
    message.deleted_at !== null ||
    message.type === 'reaction' ||
    message.sender_kind === 'system'
  ) {
    logger.info(
      { jobId: job.id, messageId },
      'Skipping reaction for an unavailable message',
    );
    return;
  }
  if (!message.provider_message_id) {
    throw new Error('Reaction target has no provider message id.');
  }
  if (!provider) throw new Error('Channel provider is not ready.');

  const recipient = resolveRecipientJid(message.wa_jid, message.phone_e164);
  if (!recipient) throw new Error('Reaction target has no recipient JID.');

  await provider.sendReaction(
    recipient,
    {
      fromMe: message.direction === 'out',
      id: message.provider_message_id,
    },
    payload.emoji,
  );
};
