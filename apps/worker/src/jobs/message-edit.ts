import { resolveRecipientJid } from '../outbound/sender.js';
import type { JobHandler } from './runner.js';

type MessageEditPayload = {
  message_id: string;
  body?: string;
};

type MessageEditRow = {
  provider_message_id: string | null;
  body: string | null;
  wa_jid: string | null;
  phone_e164: string | null;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const handleMessageEdit: JobHandler = async (
  job,
  { logger, pool, provider },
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
         message.body,
         contact.wa_jid,
         contact.phone_e164
       from public.messages as message
       join public.conversations as conversation
         on conversation.id = message.conversation_id
       join public.contacts as contact
         on contact.id = conversation.contact_id
       where message.id = $1
         and message.direction = 'out'
         and message.sender_kind = 'user'`,
      [messageId],
    );
    const message = rows[0];
    if (!message) throw new Error('Outbound message was not found.');
    if (!message.provider_message_id) {
      throw new Error('Outbound message has no provider message id.');
    }
    if (
      typeof payload.body === 'string' &&
      payload.body !== message.body
    ) {
      logger.info(
        { jobId: job.id, messageId },
        'Skipping superseded message edit',
      );
      return;
    }
    const body = typeof payload.body === 'string' ? payload.body : message.body;
    if (body === null) throw new Error('Outbound message has no body.');
    if (!provider) throw new Error('Channel provider is not ready.');

    const recipient = resolveRecipientJid(message.wa_jid, message.phone_e164);
    if (!recipient) throw new Error('Outbound message has no recipient JID.');

    await provider.editMessage(recipient, message.provider_message_id, body);
  } catch (error) {
    if (job.attempts >= job.max_attempts) {
      try {
        await pool.query(
          `update public.messages
           set error = 'edit_failed'
           where id = $1`,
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
