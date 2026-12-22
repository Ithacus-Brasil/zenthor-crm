'use client';

import { useEffect, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';

const QUALIFIED_STAGE_MAX_AGE_MS = 2 * 60 * 1000;

type ContactStageUpdate = {
  id: string;
  stage_id: string | null;
  stage_entered_at: string | null;
  is_demo: boolean | null;
};

function playQualifiedLeadChime(context: AudioContext) {
  try {
    const startAt = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(784, startAt);
    oscillator.frequency.setValueAtTime(1046.5, startAt + 0.2);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(0.12, startAt + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.18);
    envelope.gain.setValueAtTime(0.0001, startAt + 0.2);
    envelope.gain.exponentialRampToValueAtTime(0.12, startAt + 0.225);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.4);

    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.41);
  } catch {
    return;
  }
}

export function useQualifiedLeadSound(
  userId: string,
  qualifiedStageId: string | null,
) {
  const supabase = useMemo(() => createClient(), []);
  const audioContext = useRef<AudioContext | null>(null);
  const audioReady = useRef(false);
  const pendingChime = useRef(false);
  const playedTransitions = useRef(new Set<string>());

  useEffect(() => {
    const AudioContextConstructor = globalThis.AudioContext;
    if (typeof AudioContextConstructor !== 'function') return;

    const unlockEvents = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    const removeListeners = () => {
      for (const event of unlockEvents) {
        window.removeEventListener(event, resumeAudio);
      }
    };
    function resumeAudio() {
      try {
        const context = audioContext.current ?? new AudioContextConstructor();
        audioContext.current = context;
        void context
          .resume()
          .then(() => {
            if (context.state === 'suspended') return;
            removeListeners();
            audioReady.current = true;
            if (pendingChime.current) {
              pendingChime.current = false;
              playQualifiedLeadChime(context);
            }
          })
          .catch(() => {});
      } catch {
        removeListeners();
      }
    }

    for (const event of unlockEvents) {
      window.addEventListener(event, resumeAudio);
    }

    return removeListeners;
  }, []);

  useEffect(() => {
    if (!qualifiedStageId) return;

    const channel = supabase
      .channel(`qualified-lead-sound:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'contacts',
          filter: `assignee_user_id=eq.${userId}`,
        },
        (payload) => {
          const contact = payload.new as ContactStageUpdate;
          if (
            contact.stage_id !== qualifiedStageId ||
            contact.is_demo ||
            !contact.stage_entered_at
          ) {
            return;
          }

          const age = Date.now() - Date.parse(contact.stage_entered_at);
          if (
            !Number.isFinite(age) ||
            Math.abs(age) > QUALIFIED_STAGE_MAX_AGE_MS
          ) {
            return;
          }

          const transitionKey = `${contact.id}:${contact.stage_entered_at}`;
          if (playedTransitions.current.has(transitionKey)) return;
          playedTransitions.current.add(transitionKey);

          const context = audioContext.current;
          if (!context || !audioReady.current) {
            pendingChime.current = true;
            return;
          }
          playQualifiedLeadChime(context);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qualifiedStageId, supabase, userId]);
}
