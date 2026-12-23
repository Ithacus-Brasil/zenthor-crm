'use client';

import { ChevronLeft, ChevronUp, Lock, Mic, Trash2 } from 'lucide-react';
import {
  HOLD_CANCEL_DISTANCE,
  HOLD_LOCK_DISTANCE,
  type HoldGesture,
} from '@/components/conversations/use-hold-to-record';
import { formatMediaDuration } from '@/lib/conversations/media';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';

export type VoiceBarMode =
  'holding' | 'locked' | 'ready' | 'sending' | 'cancelling';

const LEVEL_BARS = 32;

function Duration({ ms }: { ms: number }) {
  return (
    <span
      aria-label="Duração da gravação"
      className="min-w-10 shrink-0 font-mono text-size-label tabular-nums text-marinho"
    >
      {formatMediaDuration(ms / 1000)}
    </span>
  );
}

/** Animated level bars shown while a locked recording runs. */
function LevelBars() {
  return (
    <span
      aria-hidden="true"
      className="flex h-6 min-w-0 flex-1 items-center gap-0.5 overflow-hidden"
    >
      {Array.from({ length: LEVEL_BARS }, (_, index) => (
        <span
          className="h-full w-0.5 shrink-0 scale-y-50 rounded-full bg-marinho/50 motion-safe:animate-voice-bar"
          key={index}
          style={{ animationDelay: `${(index * 137) % 900}ms` }}
        />
      ))}
    </span>
  );
}

type VoiceRecordingBarProps = {
  disabled: boolean;
  gesture: HoldGesture | null;
  mode: VoiceBarMode;
  onCancel: () => void;
  recordingMs: number;
};

/**
 * The composer row while a voice note is being recorded, WhatsApp style:
 * a blinking mic, the timer and "slide to cancel" while the finger is down;
 * trash, timer and live bars once the recording is locked.
 */
export function VoiceRecordingBar({
  disabled,
  gesture,
  mode,
  onCancel,
  recordingMs,
}: VoiceRecordingBarProps) {
  if (mode === 'cancelling') {
    return (
      <div
        aria-hidden="true"
        className="relative flex h-10 min-w-0 flex-1 items-center pl-2 pointer-coarse:h-11"
      >
        <span className="relative flex size-8 items-end justify-center">
          <Trash2
            className="text-texto2 motion-safe:animate-voice-trash"
            size={22}
          />
          <Mic
            className="absolute top-0 text-alerta motion-safe:animate-voice-mic-drop"
            size={18}
          />
        </span>
      </div>
    );
  }

  if (mode === 'holding') {
    const dx = gesture?.dx ?? 0;
    const progress = Math.min(1, -dx / HOLD_CANCEL_DISTANCE);
    return (
      <div className="flex h-10 min-w-0 flex-1 items-center gap-2 pl-2 pointer-coarse:h-11">
        <Mic
          aria-hidden="true"
          className="shrink-0 text-alerta motion-safe:animate-pulse"
          size={20}
        />
        <Duration ms={recordingMs} />
        <span className="sr-only">Gravando áudio</span>
        <span
          className="flex min-w-0 flex-1 items-center justify-center overflow-hidden"
          style={{
            opacity: 1 - progress * 0.85,
            transform: `translateX(${dx * 0.6}px)`,
          }}
        >
          <span className="flex items-center gap-0.5 whitespace-nowrap text-size-label text-texto2 motion-safe:animate-voice-hint">
            <ChevronLeft aria-hidden="true" size={16} />
            {ptBR.conversations.message.slideToCancel}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-10 min-w-0 flex-1 items-center gap-2 pointer-coarse:h-11">
      {mode !== 'sending' ? (
        <button
          aria-label={ptBR.conversations.message.cancel}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-texto2 transition-colors hover:bg-fundo hover:text-alerta focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-texto2/40"
          disabled={disabled}
          onClick={onCancel}
          type="button"
        >
          <Trash2 aria-hidden="true" size={20} />
        </button>
      ) : null}
      <span
        aria-hidden="true"
        className={cn(
          'size-2.5 shrink-0 rounded-full bg-alerta',
          mode === 'locked' && 'motion-safe:animate-pulse',
          mode === 'sending' && 'ml-3',
        )}
      />
      <Duration ms={recordingMs} />
      {mode === 'locked' ? (
        <>
          <span className="sr-only">Gravando áudio</span>
          <LevelBars />
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate text-size-label text-texto2">
          {mode === 'ready' ? 'Limite de 5 min atingido' : 'Enviando…'}
        </span>
      )}
    </div>
  );
}

/**
 * The padlock that rises above the mic while the finger is down. Sliding up
 * pulls it along; past the lock distance the recording keeps going hands-free.
 */
export function VoiceLockHint({ gesture }: { gesture: HoldGesture }) {
  const progress = Math.min(1, -gesture.dy / HOLD_LOCK_DISTANCE);
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-full mx-auto mb-6 flex w-10 justify-center motion-safe:animate-voice-lock-in"
    >
      <span
        className="flex flex-col items-center gap-1 rounded-full border border-fio bg-branco px-2 pb-2 pt-3 text-texto2 shadow-floating"
        style={{
          transform: `translateY(${gesture.dy * 0.5}px)`,
        }}
      >
        <Lock className={cn(progress > 0.6 && 'text-marinho')} size={18} />
        <ChevronUp
          className="motion-safe:animate-voice-chevron"
          size={16}
          style={{ opacity: 1 - progress }}
        />
      </span>
    </span>
  );
}
