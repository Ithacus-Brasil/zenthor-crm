'use server';

import { randomUUID } from 'node:crypto';
import { getAiModels, GuardedLlm } from '@zenthor/ai';
import { captureMessage } from '@sentry/nextjs';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { SupabaseUsageRecorder } from '@/lib/ai/recorders';
import { createTestChatProvider } from '@/lib/ai/test-chat-provider';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type TranscribeAudioError =
  'forbidden' | 'not_ready' | 'rate_limited' | 'not_configured' | 'failed';

const messageIdSchema = z.string().uuid();
const MAX_TRANSCRIPTIONS_PER_HOUR = 60;

export async function transcribeAudioAction(input: unknown) {
  const user = await getCurrentUser();
  const parsedId = messageIdSchema.safeParse(input);
  if (!parsedId.success) {
    return { ok: false as const, error: 'forbidden' as const };
  }

  const supabase = await createClient();
  const { data: message, error: accessError } = await supabase
    .from('messages')
    .select(
      'id, conversation_id, direction, type, media_status, transcript, media_path, media_mime, media_file_name, media_duration_s, is_demo, conversation:conversations!messages_conversation_id_fkey!inner(contact:contacts!conversations_contact_id_fkey!inner(stage:pipeline_stages!contacts_stage_id_fkey(system_kind)))',
    )
    .eq('id', parsedId.data)
    .maybeSingle();
  if (accessError || !message) {
    return { ok: false as const, error: 'forbidden' as const };
  }
  if (
    message.direction !== 'in' ||
    message.type !== 'audio' ||
    message.media_status !== 'ready'
  ) {
    return { ok: false as const, error: 'not_ready' as const };
  }
  if (message.transcript?.trim()) {
    return {
      ok: true as const,
      transcript: message.transcript,
      cached: true,
    };
  }
  if (!message.media_path || !message.media_mime) {
    return { ok: false as const, error: 'not_ready' as const };
  }

  try {
    const admin = createAdminClient();
    const now = new Date();
    const { count, error: rateError } = await admin
      .from('ai_usage_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('purpose', 'transcription_on_demand')
      .gte(
        'created_at',
        new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
      );
    if (rateError) {
      captureMessage('ai_audio_transcription_rate_check_failed', {
        level: 'error',
      });
      return { ok: false as const, error: 'rate_limited' as const };
    }
    if ((count ?? 0) >= MAX_TRANSCRIPTIONS_PER_HOUR) {
      return { ok: false as const, error: 'rate_limited' as const };
    }

    const provider = createTestChatProvider();
    if (!provider) {
      return { ok: false as const, error: 'not_configured' as const };
    }

    const { data: audio, error: downloadError } = await admin.storage
      .from('media')
      .download(message.media_path);
    if (downloadError || !audio) {
      throw downloadError ?? new Error('Audio download returned no data.');
    }
    const audioBytes = new Uint8Array(await audio.arrayBuffer());
    const aiTurnId = randomUUID();
    const transcript = (
      await new GuardedLlm(
        provider,
        new SupabaseUsageRecorder(admin),
      ).transcribe(
        {
          purpose: 'transcription_on_demand',
          mode: 'live',
          conversationId: message.conversation_id,
          aiTurnId,
          userId: user.id,
          loadGuardState: async () => ({
            aiEnabled: true,
            conversationAiPaused: false,
            assigneeKind: 'none',
            inbox: 'sales',
            optOut: false,
            isDemo: message.is_demo,
            contactDisqualified:
              message.conversation?.contact?.stage?.system_kind ===
              'disqualified',
          }),
        },
        {
          model: getAiModels().transcribeModel,
          audio: audioBytes,
          mimeType: message.media_mime,
          fileName:
            message.media_file_name?.trim() ||
            message.media_path.split('/').at(-1) ||
            'audio',
          durationSeconds: message.media_duration_s,
        },
      )
    ).text.trim();
    if (!transcript) throw new Error('Audio transcription returned no text.');

    const { error: updateError } = await admin
      .from('messages')
      .update({ transcript })
      .eq('id', message.id);
    if (updateError) throw updateError;

    return { ok: true as const, transcript, cached: false };
  } catch {
    captureMessage('ai_audio_transcription_failed', { level: 'error' });
    return { ok: false as const, error: 'failed' as const };
  }
}
