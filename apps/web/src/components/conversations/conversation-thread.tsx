'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from 'react';
import { formatPhoneBR } from '@zenthor/core';
import {
  Bot,
  Check,
  CornerUpLeft,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  CircleAlert,
  Clock,
  ClipboardCopy,
  FileText,
  Forward,
  Image,
  ImageOff,
  Info,
  MapPin,
  Mic,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Reply,
  Smile,
  Tag as TagIcon,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import NextImage from 'next/image';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { DemoBadge } from '@/components/ui/demo-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Tag } from '@/components/ui/tag';
import { Textarea } from '@/components/ui/textarea';
import { transcribeAudioAction } from '@/app/(app)/conversas/transcribe-actions';
import type { TranscribeAudioError } from '@/app/(app)/conversas/transcribe-actions';
import { notify } from '@/lib/notify';
import { formatMessageDay, formatMessageTime } from '@/lib/conversations/time';
import {
  canDeleteMessage,
  canEditMessage,
} from '@/lib/conversations/message-edit';
import {
  handoffReasonLabel,
  isDisqualifyingHandoffReason,
} from '@/lib/contacts/handoff-reason-label';
import { conversationReadBottomThresholdPx } from '@/lib/conversations/unread';
import { isContactTyping } from '@/lib/conversations/typing';
import {
  createWaveformBars,
  formatMediaDuration,
  formatMediaSize,
  formatUploadProgress,
  type MediaAttachment,
} from '@/lib/conversations/media';
import type {
  ConversationListRow,
  ConversationMessageRow,
  DeletedMessageOriginal,
} from '@/lib/conversations/query';
import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';
import {
  resolveQuickReply,
  type QuickReplyContext,
} from '@/lib/conversations/quick-replies';
import {
  quotedAuthorLabel,
  quotedMessageText,
  type ConversationReplyTarget,
} from '@/lib/conversations/quote';
import type { TaskSendDraft } from '@/lib/tasks/types';
import type {
  AssistedSendCompletion,
  AssistedSendRun,
} from '@/lib/lists/assisted-run';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  MessageComposer,
  type MessageComposerHandle,
} from './message-composer';

export type ConversationMessageView = Pick<
  ConversationMessageRow,
  | 'id'
  | 'conversation_id'
  | 'direction'
  | 'sender_kind'
  | 'sender_user_id'
  | 'type'
  | 'status'
  | 'created_at'
  | 'client_id'
> &
  Partial<
    Omit<
      ConversationMessageRow,
      | 'id'
      | 'conversation_id'
      | 'direction'
      | 'sender_kind'
      | 'sender_user_id'
      | 'type'
      | 'status'
      | 'created_at'
      | 'client_id'
    >
  > & {
    optimistic?: boolean;
    localFile?: File;
    uploadProgress?: number;
    uploadError?: boolean;
    media_signed_url?: string | null;
    media_signed_expires_at?: number;
    media_unavailable?: boolean;
  };

type ConversationThreadProps = {
  /** Phones: where the header's back arrow goes (the conversation list). */
  backHref?: string;
  /** Below xl the contact panel opens in a sheet from the header. */
  onOpenDetails?: () => void;
  conversation: ConversationListRow;
  currentUserId: string;
  canViewDeletedMessages: boolean;
  canManageAllMessages: boolean;
  quickReplyContext: QuickReplyContext;
  messages: ConversationMessageView[];
  hasMoreMessages: boolean;
  isReconnecting: boolean;
  currentUserName: string;
  newMessagesCount: number;
  now: number;
  onLoadOlder: () => Promise<boolean>;
  onReachedBottom: (distanceFromBottom: number) => void;
  onScrollDistanceChange: (distanceFromBottom: number) => void;
  onDownloadDocument: (message: ConversationMessageView) => void;
  onSend: (
    body: string,
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  replyTarget?: ConversationReplyTarget | null;
  onReply?: (target: ConversationReplyTarget) => void;
  onClearReply?: (messageId: string) => void;
  taskDraft?: TaskSendDraft | null;
  taskActionPending?: boolean;
  onDiscardTask?: () => void;
  onCompleteTask?: () => Promise<void>;
  assistedRun?: AssistedSendRun | null;
  assistedCompletion?: AssistedSendCompletion | null;
  assistedSendPending?: boolean;
  onAssistedNext?: () => void;
  onAssistedSkip?: () => void;
  onEndAssistedRun?: () => void;
  onSendMedia: (
    attachments: readonly MediaAttachment[],
    caption: string,
    signal: AbortSignal,
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  onSendGallery: (
    items: readonly ConversationPickerSendItem[],
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  onRefreshMedia: (message: ConversationMessageView) => Promise<void>;
  onRetry: (message: ConversationMessageView) => Promise<void>;
  onEditMessage: (
    message: ConversationMessageView,
    body: string,
  ) => Promise<void>;
  onDeleteMessage: (message: ConversationMessageView) => Promise<void>;
  onReactToMessage: (
    message: ConversationMessageView,
    emoji: string,
  ) => Promise<void>;
  onForwardMessage: (
    message: ConversationMessageView,
    targetConversationId: string,
  ) => Promise<void>;
  onSearchForwardTargets: (search: string) => Promise<ConversationListRow[]>;
  onLoadDeletedOriginal: (
    messageId: string,
  ) => Promise<DeletedMessageOriginal | null>;
  onSetAiPaused: (paused: boolean) => Promise<void>;
  onSetInbox: (inbox: ConversationListRow['inbox']) => Promise<void>;
};

function originLabel(sourceType: string | null | undefined) {
  if (
    sourceType === 'seeds' ||
    sourceType === 'nets' ||
    sourceType === 'spears'
  ) {
    return ptBR.settings.sources.groups[sourceType];
  }
  return null;
}

function formatMessageInfoTime(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

const reactionEmojis = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

function messageKind(
  message: Pick<ConversationMessageView, 'type' | 'media_duration_s'>,
) {
  switch (message.type) {
    case 'image':
      return { icon: Image, label: ptBR.conversations.message.image };
    case 'video':
      return { icon: Video, label: ptBR.conversations.message.video };
    case 'audio': {
      const duration =
        message.media_duration_s === null ||
        message.media_duration_s === undefined
          ? ''
          : ` (${Math.floor(message.media_duration_s / 60)}:${String(
              Math.floor(message.media_duration_s % 60),
            ).padStart(2, '0')})`;
      return {
        icon: Mic,
        label: `${ptBR.conversations.message.audio}${duration}`,
      };
    }
    case 'document':
      return { icon: FileText, label: ptBR.conversations.message.document };
    case 'location':
      return { icon: MapPin, label: ptBR.conversations.message.location };
    case 'sticker':
      return { icon: Smile, label: ptBR.conversations.message.sticker };
    case 'unsupported':
      return { icon: FileText, label: ptBR.conversations.message.unsupported };
    case 'reaction':
    case 'text':
      return null;
  }
}

function senderLabel(
  message: ConversationMessageView,
  currentUserName: string,
) {
  switch (message.sender_kind) {
    case 'ai':
      return (
        <span className="inline-flex items-center gap-1">
          <Bot aria-hidden="true" size={12} />
          {ptBR.conversations.message.ai}
        </span>
      );
    case 'user':
      return message.sender?.full_name ?? currentUserName;
    case 'automation':
      return ptBR.conversations.message.automation;
    case 'contact':
    case 'system':
      return null;
  }
}

function MessageStatus({
  message,
  onRetry,
}: {
  message: ConversationMessageView;
  onRetry: () => void;
}) {
  if (message.status === 'failed') {
    if (message.error === 'superseded') {
      return (
        <span className="inline-flex items-center gap-1 text-meta text-texto2">
          <CircleAlert aria-hidden="true" size={14} />
          {ptBR.conversations.message.superseded}
        </span>
      );
    }
    if (message.sender_kind !== 'user') {
      return (
        <span className="inline-flex items-center gap-1 text-size-caption text-alerta">
          <CircleAlert aria-hidden="true" size={14} />
          {ptBR.conversations.message.failed}
        </span>
      );
    }
    return (
      <button
        aria-label={`${ptBR.conversations.message.failed} · ${ptBR.conversations.message.retry}`}
        className="inline-flex items-center gap-1 text-size-caption text-alerta hover:underline"
        onClick={onRetry}
        type="button"
      >
        <CircleAlert aria-hidden="true" size={14} />
        {ptBR.conversations.message.failed} · {ptBR.conversations.message.retry}
      </button>
    );
  }

  let Icon = Clock;
  if (message.status === 'sent') Icon = Check;
  if (message.status === 'delivered' || message.status === 'read') {
    Icon = CheckCheck;
  }

  return (
    <span
      aria-label={`Status: ${message.status}`}
      className="text-texto2"
      title={message.status}
    >
      <Icon
        aria-hidden="true"
        className={message.status === 'read' ? 'stroke-verde' : undefined}
        size={14}
      />
    </span>
  );
}

function QuotedMessageBlock({
  message,
  loadedQuoted,
  contactName,
  outgoing,
  onJump,
}: {
  message: ConversationMessageView;
  loadedQuoted: ConversationMessageView | undefined;
  contactName: string;
  outgoing: boolean;
  onJump: (messageId: string) => void;
}) {
  const quoted = message.quoted;
  const surface = outgoing ? 'bg-branco/70' : 'bg-faixa';

  if (!quoted) {
    return (
      <div
        className={`mb-1.5 flex items-center gap-1.5 rounded-control border-l-4 border-fio px-2 py-1.5 text-size-caption text-texto2 ${surface}`}
      >
        <CornerUpLeft aria-hidden="true" className="shrink-0" size={13} />
        {ptBR.conversations.message.quotedUnavailable}
      </div>
    );
  }

  const kind = messageKind(quoted);
  const KindIcon = kind?.icon;
  const text = quotedMessageText(quoted);
  const thumbnail =
    quoted.type === 'image' && loadedQuoted?.media_signed_url
      ? loadedQuoted.media_signed_url
      : null;
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-size-caption font-semibold text-marinho">
          {quotedAuthorLabel(quoted, contactName)}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-size-caption text-texto2">
          {KindIcon && kind ? (
            <>
              <KindIcon aria-hidden="true" className="shrink-0" size={13} />
              {!text ? <span>{kind.label}</span> : null}
            </>
          ) : null}
          {text ? (
            <span className="line-clamp-2 break-words">{text}</span>
          ) : null}
        </span>
      </span>
      {thumbnail ? (
        <NextImage
          alt=""
          className="size-10 shrink-0 rounded-control object-cover"
          height={40}
          src={thumbnail}
          unoptimized
          width={40}
        />
      ) : null}
    </>
  );
  const className = `mb-1.5 flex w-full min-w-48 items-center gap-2 rounded-control border-l-4 border-marinho px-2 py-1.5 text-left ${surface}`;

  return loadedQuoted ? (
    <button
      aria-label={ptBR.conversations.message.quotedJump}
      className={`${className} hover:bg-linha-hover`}
      onClick={() => onJump(quoted.id)}
      type="button"
    >
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

function DaySeparator({ label }: { label: string }) {
  return (
    <div className="flex justify-center pb-1 pt-2">
      <span className="rounded-control bg-faixa/70 px-2.5 py-1 text-size-caption font-medium text-texto2">
        {label}
      </span>
    </div>
  );
}

function locationDetails(value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const location = value as Record<string, unknown>;
  const latitude =
    typeof location.lat === 'number'
      ? location.lat
      : typeof location.latitude === 'number'
        ? location.latitude
        : null;
  const longitude =
    typeof location.lng === 'number'
      ? location.lng
      : typeof location.longitude === 'number'
        ? location.longitude
        : null;

  return {
    latitude,
    longitude,
    name: typeof location.name === 'string' ? location.name : null,
    address: typeof location.address === 'string' ? location.address : null,
  };
}

function LocationCard({ message }: { message: ConversationMessageView }) {
  const location = locationDetails(message.location);
  const details = [location?.name, location?.address].filter(Boolean);
  const mapQuery =
    location?.latitude !== null &&
    location?.latitude !== undefined &&
    location.longitude !== null &&
    location.longitude !== undefined
      ? `${location.latitude},${location.longitude}`
      : null;

  return (
    <div className="flex w-message-bubble max-w-full items-start gap-3 rounded-control bg-fundo p-3">
      <MapPin
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-texto2"
        size={20}
      />
      <div className="min-w-0 flex-1">
        <p className="text-size-label font-medium text-marinho">
          {details[0] ?? ptBR.conversations.message.location}
        </p>
        {details[1] ? (
          <p className="mt-0.5 text-size-caption text-texto2">{details[1]}</p>
        ) : null}
        {mapQuery ? (
          <a
            className="mt-2 inline-block text-size-caption font-medium text-marinho hover:underline"
            href={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}`}
            rel="noreferrer"
            target="_blank"
          >
            {ptBR.conversations.message.openMap}
          </a>
        ) : null}
      </div>
    </div>
  );
}

function MediaSkeleton() {
  return (
    <div
      aria-label={ptBR.conversations.message.mediaLoadPending}
      className="flex h-36 w-message-bubble max-w-full flex-col items-center justify-center gap-3 rounded-control bg-fundo"
      role="status"
    >
      <span className="h-5 w-32 animate-pulse rounded bg-faixa" />
      <span className="text-size-caption text-texto2">
        {ptBR.conversations.message.mediaLoadPending}
      </span>
    </div>
  );
}

function AudioMessagePlayer({
  message,
  onError,
}: {
  message: ConversationMessageView;
  onError: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(message.media_duration_s ?? 0);
  const bars = useMemo(() => createWaveformBars(message.id, 16), [message.id]);
  const totalDuration = duration || message.media_duration_s || 0;
  const playedBars =
    totalDuration > 0
      ? Math.floor((currentTime / totalDuration) * bars.length)
      : 0;

  useEffect(() => {
    audioRef.current?.load();
  }, [message.media_signed_url]);

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        onError();
      }
    } else {
      audio.pause();
    }
  }

  return (
    <div className="flex max-w-full items-center gap-2.5">
      <button
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-marinho text-branco hover:bg-marinho-hover focus-visible:outline-none focus-visible:shadow-focus"
        onClick={() => void togglePlayback()}
        type="button"
      >
        {playing ? (
          <Pause aria-hidden="true" size={14} fill="currentColor" />
        ) : (
          <Play aria-hidden="true" size={14} fill="currentColor" />
        )}
      </button>
      <div
        aria-hidden="true"
        className="flex h-6 min-w-0 items-center gap-compact overflow-hidden"
      >
        {bars.map((height, index) => (
          <span
            className={`w-message-progress shrink-0 rounded-full ${
              index < playedBars ? 'bg-marinho' : 'bg-texto2/60'
            }`}
            key={`${message.id}-${index}`}
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
      <p className="shrink-0 text-meta tabular-nums text-texto2">
        {playing || currentTime > 0
          ? `${formatMediaDuration(currentTime)} / ${formatMediaDuration(totalDuration)}`
          : formatMediaDuration(totalDuration)}
      </p>
      <audio
        className="hidden"
        onDurationChange={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onEnded={() => setPlaying(false)}
        onError={onError}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
        preload="none"
        ref={audioRef}
        src={message.media_signed_url ?? undefined}
      />
    </div>
  );
}

function ConversationMediaContent({
  message,
  onOpenImage,
  onRefresh,
  onDownloadDocument,
}: {
  message: ConversationMessageView;
  onOpenImage: (message: ConversationMessageView) => void;
  onRefresh: (message: ConversationMessageView) => Promise<void>;
  onDownloadDocument: (message: ConversationMessageView) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [localError, setLocalError] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] =
    useState<TranscribeAudioError | null>(null);
  const [localTranscript, setLocalTranscript] = useState<string | null>(null);
  const unavailableRef = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setLocalError(true);
    try {
      await onRefresh(message);
    } finally {
      setRefreshing(false);
    }
  }, [message, onRefresh, refreshing]);

  useEffect(() => {
    if (message.media_signed_url) {
      setLocalError(false);
      unavailableRef.current = false;
    }
  }, [message.media_signed_url]);

  useEffect(() => {
    if (message.transcript?.trim()) {
      setLocalTranscript(null);
      setTranscriptionError(null);
    }
  }, [message.transcript]);

  async function transcribeAudio() {
    if (transcribing) return;
    setTranscribing(true);
    setTranscriptionError(null);
    try {
      const result = await transcribeAudioAction(message.id);
      if (!result.ok) {
        setTranscriptionError(result.error);
        return;
      }
      setLocalTranscript(result.transcript);
    } catch {
      setTranscriptionError('failed');
    } finally {
      setTranscribing(false);
    }
  }

  useEffect(() => {
    if (
      message.media_unavailable &&
      message.media_status === 'ready' &&
      !unavailableRef.current
    ) {
      unavailableRef.current = true;
      void refresh();
    }
  }, [message.media_status, message.media_unavailable, refresh]);

  useEffect(() => {
    if (!message.media_signed_url || !message.media_signed_expires_at) return;
    const timeout = window.setTimeout(
      () => void refresh(),
      Math.max(0, message.media_signed_expires_at - Date.now() + 250),
    );
    return () => window.clearTimeout(timeout);
  }, [
    message.media_signed_expires_at,
    message.media_signed_url,
    message.id,
    refresh,
  ]);

  function handleMediaError() {
    void refresh();
  }

  if (message.media_status === 'failed' || (localError && !refreshing)) {
    return (
      <div className="flex items-center gap-2 rounded-control bg-fundo px-3 py-3 text-size-caption text-texto2">
        <ImageOff aria-hidden="true" size={17} />
        {ptBR.conversations.message.mediaUnavailable}
      </div>
    );
  }
  if (
    message.media_status === 'pending' ||
    refreshing ||
    !message.media_signed_url
  ) {
    return <MediaSkeleton />;
  }

  if (message.type === 'image' || message.type === 'sticker') {
    const sticker = message.type === 'sticker';
    const size = sticker ? 120 : 280;
    return (
      <button
        aria-label="Abrir imagem"
        className={`block overflow-hidden ${sticker ? 'size-contact-photo' : 'w-message-bubble max-w-full'}`}
        onClick={() => onOpenImage(message)}
        type="button"
      >
        <NextImage
          alt={message.caption ?? ''}
          className={`object-cover ${sticker ? 'size-contact-photo' : 'h-media-preview w-full rounded-control'}`}
          height={size}
          onError={handleMediaError}
          src={message.media_signed_url}
          unoptimized
          width={size}
        />
      </button>
    );
  }

  if (message.type === 'video') {
    return (
      <video
        className="max-h-message-preview w-message-bubble max-w-full rounded-control bg-marinho"
        controls
        onError={handleMediaError}
        preload="metadata"
        src={message.media_signed_url}
      />
    );
  }

  if (message.type === 'audio') {
    const transcript = message.transcript?.trim() || localTranscript;
    return (
      <div className="space-y-1.5">
        <AudioMessagePlayer message={message} onError={handleMediaError} />
        {transcript ? (
          <p className="text-size-label text-texto2">
            <span>{ptBR.conversations.message.transcriptLabel}</span>{' '}
            {transcript}
          </p>
        ) : message.direction === 'in' ? (
          <div>
            <button
              aria-busy={transcribing}
              className="-mx-1 inline-flex items-center gap-1 rounded-control px-1 py-0.5 text-size-caption font-semibold text-marinho hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-60"
              disabled={transcribing}
              onClick={() => void transcribeAudio()}
              type="button"
            >
              <FileText aria-hidden="true" size={14} />
              {transcribing
                ? ptBR.conversations.message.transcribingAudio
                : ptBR.conversations.message.transcribeAudio}
            </button>
            {transcriptionError ? (
              <p className="mt-1 text-size-caption text-alerta" role="alert">
                {
                  ptBR.conversations.message.transcriptionErrors[
                    transcriptionError
                  ]
                }
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  if (message.type === 'document') {
    const filename =
      message.media_file_name?.trim() ||
      message.media_path?.split('/').at(-1) ||
      ptBR.conversations.message.document;
    return (
      <div className="flex w-message-bubble max-w-full items-center gap-3 rounded-control bg-fundo p-3">
        <FileText
          aria-hidden="true"
          className="shrink-0 text-texto2"
          size={22}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-size-label font-medium text-marinho">
            {filename}
          </p>
          <p className="text-meta text-texto2">
            {message.media_size === null || message.media_size === undefined
              ? '—'
              : formatMediaSize(message.media_size)}
          </p>
        </div>
        <a
          className="shrink-0 text-size-caption font-medium text-marinho hover:underline"
          download={filename}
          href={message.media_signed_url}
          onClick={(event) => {
            event.preventDefault();
            onDownloadDocument(message);
          }}
          rel="noreferrer"
          target="_blank"
        >
          {ptBR.conversations.message.download}
        </a>
      </div>
    );
  }

  return null;
}

export function ConversationThread({
  backHref,
  onOpenDetails,
  conversation,
  currentUserId,
  canViewDeletedMessages,
  canManageAllMessages,
  quickReplyContext,
  messages,
  hasMoreMessages,
  isReconnecting,
  currentUserName,
  newMessagesCount,
  now,
  onLoadOlder,
  onReachedBottom,
  onScrollDistanceChange,
  onSend,
  onSendMedia,
  onSendGallery,
  onDownloadDocument,
  onRefreshMedia,
  onRetry,
  onEditMessage,
  onDeleteMessage,
  onReactToMessage,
  onForwardMessage,
  onSearchForwardTargets,
  onLoadDeletedOriginal,
  onSetAiPaused,
  onSetInbox,
  replyTarget,
  onReply,
  onClearReply,
  taskDraft,
  taskActionPending = false,
  onDiscardTask,
  onCompleteTask,
  assistedRun,
  assistedCompletion,
  assistedSendPending = false,
  onAssistedNext,
  onAssistedSkip,
  onEndAssistedRun,
}: ConversationThreadProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<MessageComposerHandle>(null);
  const pendingAnchorRef = useRef<{ top: number; height: number } | null>(null);
  const stickToBottomRef = useRef(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [messageMenuId, setMessageMenuId] = useState<string | null>(null);
  const [deleteMessageId, setDeleteMessageId] = useState<string | null>(null);
  const [infoMessageId, setInfoMessageId] = useState<string | null>(null);
  const [forwardMessageId, setForwardMessageId] = useState<string | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardTargets, setForwardTargets] = useState<ConversationListRow[]>(
    [],
  );
  const [forwardTarget, setForwardTarget] =
    useState<ConversationListRow | null>(null);
  const [loadingForwardTargets, setLoadingForwardTargets] = useState(false);
  const [deletedOriginal, setDeletedOriginal] =
    useState<DeletedMessageOriginal | null>(null);
  const [loadingDeletedOriginal, setLoadingDeletedOriginal] = useState(false);
  const [originalRequested, setOriginalRequested] = useState(false);
  const [touchStart, setTouchStart] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [threadToast, setThreadToast] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<
    string | null
  >(null);
  const highlightTimerRef = useRef<number | null>(null);
  const threadToastTimerRef = useRef<number | null>(null);
  const [lightboxMessageId, setLightboxMessageId] = useState<string | null>(
    null,
  );
  const lightboxMessage =
    messages.find(({ id }) => id === lightboxMessageId) ?? null;
  const infoMessage = messages.find(({ id }) => id === infoMessageId) ?? null;
  const deleteMessage =
    messages.find(({ id }) => id === deleteMessageId) ?? null;
  const forwardMessageRecord =
    messages.find(({ id }) => id === forwardMessageId) ?? null;
  const messagesById = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages],
  );

  useEffect(() => {
    if (!forwardMessageId) return;
    let active = true;
    setLoadingForwardTargets(true);
    void onSearchForwardTargets(forwardSearch)
      .then((targets) => {
        if (active) setForwardTargets(targets);
      })
      .catch(() => {
        if (active) notify.error(ptBR.conversations.actionError);
      })
      .finally(() => {
        if (active) setLoadingForwardTargets(false);
      });
    return () => {
      active = false;
    };
  }, [forwardMessageId, forwardSearch, onSearchForwardTargets]);

  useEffect(
    () => () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    },
    [],
  );
  const contact = conversation.contact;
  const disqualifiedReason =
    contact?.stage?.system_kind === 'disqualified' &&
    isDisqualifyingHandoffReason(contact.handoff_reason)
      ? contact.handoff_reason
      : null;
  const disqualifiedReasonLabel = disqualifiedReason
    ? handoffReasonLabel(disqualifiedReason)
    : null;
  const disqualifiedFarewellTemplate =
    disqualifiedReason && disqualifiedReason !== 'spam'
      ? ptBR.conversations.disqualified.farewellTemplates[disqualifiedReason]
      : null;
  const composerDisabled = Boolean(
    !contact || contact.opt_out || contact.anonymized_at || taskDraft?.optedOut,
  );
  const activeReplyTarget =
    replyTarget?.conversation_id === conversation.id && !composerDisabled
      ? replyTarget
      : null;
  const name =
    contact?.name ??
    (contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato');
  const typing = isContactTyping(conversation.contact_typing_at, now);
  const assistedItem = assistedRun?.items[assistedRun.index];
  const showAssistedRun = Boolean(
    assistedRun &&
    !taskDraft &&
    assistedItem &&
    assistedItem.conversationId === conversation.id &&
    assistedItem.contactId === conversation.contact_id,
  );
  const assistedItemSent = Boolean(
    showAssistedRun &&
    assistedItem &&
    assistedRun?.sent.includes(assistedItem.contactId),
  );
  const assistedOptedOut = Boolean(
    showAssistedRun && !assistedItemSent && contact?.opt_out,
  );
  const assistedDraft =
    showAssistedRun &&
    !assistedItemSent &&
    assistedRun &&
    assistedItem &&
    !contact?.opt_out
      ? resolveQuickReply(assistedRun.templateBody, {
          contactName: assistedItem.name,
          model: assistedItem.model,
          storeName: quickReplyContext.storeName,
          time: null,
        }).text
      : null;
  const showAssistedCompletion = Boolean(
    !taskDraft && assistedCompletion?.conversationId === conversation.id,
  );

  useEffect(
    () => () => {
      if (threadToastTimerRef.current !== null) {
        window.clearTimeout(threadToastTimerRef.current);
      }
    },
    [],
  );

  function jumpToMessage(messageId: string) {
    const target = scrollRef.current?.querySelector<HTMLElement>(
      `[data-message-id="${messageId}"]`,
    );
    if (!target) return;
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    target.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });
    setHighlightedMessageId(messageId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMessageId(null);
      highlightTimerRef.current = null;
    }, 1600);
  }

  useEffect(
    () => () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    },
    [],
  );

  function showToast(message: string) {
    setThreadToast(message);
    if (threadToastTimerRef.current !== null) {
      window.clearTimeout(threadToastTimerRef.current);
    }
    threadToastTimerRef.current = window.setTimeout(
      () => setThreadToast(null),
      3500,
    );
  }

  async function copyMessage(message: ConversationMessageView) {
    const text = message.body ?? message.caption;
    if (!text?.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      notify.success(ptBR.conversations.message.copied);
    } catch {
      notify.error(ptBR.conversations.actionError);
    }
  }

  function beginEdit(message: ConversationMessageView) {
    setMessageMenuId(null);
    setEditingMessageId(message.id);
    setEditDraft(
      message.type === 'text' ? (message.body ?? '') : (message.caption ?? ''),
    );
  }

  function cancelEdit() {
    setEditingMessageId(null);
    setEditDraft('');
    setSavingEdit(false);
  }

  async function saveEdit(message: ConversationMessageView) {
    const body = editDraft.trim();
    const previousValue =
      message.type === 'text' ? message.body : message.caption;
    if (!body || body === previousValue || savingEdit) {
      cancelEdit();
      return;
    }

    setSavingEdit(true);
    try {
      await onEditMessage(message, body);
      cancelEdit();
    } catch {
      setSavingEdit(false);
      showToast(ptBR.conversations.message.editError);
    }
  }

  function cancelLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function startLongPress(event: TouchEvent<HTMLElement>, messageId: string) {
    if (event.touches.length !== 1) return;
    cancelLongPress();
    const touch = event.touches[0];
    if (!touch) return;
    setTouchStart({ id: messageId, x: touch.clientX, y: touch.clientY });
    longPressTimerRef.current = window.setTimeout(() => {
      setMessageMenuId(messageId);
      longPressTimerRef.current = null;
    }, 500);
  }

  function moveLongPress(event: TouchEvent<HTMLElement>) {
    if (!touchStart || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    if (
      Math.abs(touch.clientX - touchStart.x) > 10 ||
      Math.abs(touch.clientY - touchStart.y) > 10
    ) {
      cancelLongPress();
      setTouchStart(null);
    }
  }

  function endLongPress() {
    cancelLongPress();
    setTouchStart(null);
  }

  async function runHeaderAction(
    action: () => Promise<void>,
    successMessage: string,
  ) {
    setHeaderMenuOpen(false);
    try {
      await action();
      notify.success(successMessage);
    } catch {
      notify.error(ptBR.conversations.actionError);
    }
  }

  useLayoutEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    if (pendingAnchorRef.current) {
      const anchor = pendingAnchorRef.current;
      scrollElement.scrollTop =
        anchor.top + scrollElement.scrollHeight - anchor.height;
      pendingAnchorRef.current = null;
      return;
    }

    if (stickToBottomRef.current) {
      scrollElement.scrollTop = scrollElement.scrollHeight;
    }
  }, [messages.length]);

  async function loadOlder() {
    const scrollElement = scrollRef.current;
    if (!scrollElement || loadingOlder || !hasMoreMessages) return;

    pendingAnchorRef.current = {
      top: scrollElement.scrollTop,
      height: scrollElement.scrollHeight,
    };
    setLoadingOlder(true);
    const loaded = await onLoadOlder();
    if (!loaded) pendingAnchorRef.current = null;
    setLoadingOlder(false);
  }

  function jumpToLatest() {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    stickToBottomRef.current = true;
    onScrollDistanceChange(0);
    scrollElement.scrollTop = scrollElement.scrollHeight;
    onReachedBottom(0);
  }

  const stage = contact?.stage?.name;
  const phoneAndOrigin = [
    contact?.phone_e164 ? formatPhoneBR(contact.phone_e164) : null,
    originLabel(contact?.source_type),
  ]
    .filter((value): value is string => Boolean(value))
    .join(' · ');

  return (
    <section
      aria-label="Conversa"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-fundo"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        if (event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        composerRef.current?.addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <header className="relative flex shrink-0 items-center gap-2.5 border-b border-fio bg-branco py-3 pl-2 pr-2 md:pl-5 md:pr-4">
        {backHref ? (
          <Link
            aria-label={ptBR.conversations.back}
            className="-mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-control text-marinho hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus md:hidden"
            href={backHref}
          >
            <ChevronLeft aria-hidden="true" size={22} />
          </Link>
        ) : null}
        <Avatar className="text-size-label" name={name} size={36} />
        <div className="min-w-0 flex-1">
          <h2 className="flex min-w-0 items-center gap-2 text-size-card-subtitle font-semibold text-marinho">
            <span className="truncate">{name}</span>
            {contact?.is_demo ? <DemoBadge /> : null}
          </h2>
          <p
            className={`mt-0.5 truncate text-size-caption ${
              typing ? 'font-medium text-marinho' : 'text-texto2'
            }`}
          >
            {typing ? ptBR.conversations.typing : phoneAndOrigin}
          </p>
        </div>
        {stage ? <Tag className="shrink-0 max-lg:hidden">{stage}</Tag> : null}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
          {conversation.inbox === 'other' ? (
            <Tag className="inline-flex items-center gap-1 max-lg:hidden">
              <TagIcon aria-hidden="true" size={14} />
              {ptBR.conversations.inboxOther}
            </Tag>
          ) : null}
          {conversation.ai_paused ? (
            <>
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-fundo px-2.5 text-size-caption font-medium text-marinho max-lg:hidden">
                <Pause aria-hidden="true" size={14} />
                {ptBR.conversations.aiPaused}
              </span>
              <Button
                onClick={() =>
                  void runHeaderAction(
                    () => onSetAiPaused(false),
                    ptBR.conversations.aiResumedSuccess,
                  )
                }
                type="button"
                variant="secondary"
              >
                {ptBR.conversations.resumeAi}
              </Button>
            </>
          ) : null}
          {onOpenDetails ? (
            <button
              aria-label={ptBR.conversations.contactDetails}
              className="inline-flex size-8 items-center justify-center rounded-control text-texto2 hover:bg-fundo hover:text-marinho focus-visible:outline-none focus-visible:shadow-focus xl:hidden"
              onClick={onOpenDetails}
              type="button"
            >
              <Info aria-hidden="true" size={20} />
            </button>
          ) : null}
          <div className="relative">
            <button
              aria-expanded={headerMenuOpen}
              aria-haspopup="menu"
              aria-label="Mais ações da conversa"
              className="inline-flex size-8 items-center justify-center rounded-control text-texto2 hover:bg-fundo hover:text-marinho focus-visible:outline-none focus-visible:shadow-focus"
              onClick={() => setHeaderMenuOpen((open) => !open)}
              type="button"
            >
              <MoreVertical aria-hidden="true" size={20} />
            </button>
            {headerMenuOpen ? (
              <div
                className="absolute right-0 top-full z-30 mt-1 min-w-48 rounded-control border border-fio bg-branco p-1 shadow-floating"
                role="menu"
              >
                {!conversation.ai_paused ? (
                  <button
                    className="block w-full rounded-control px-3 py-2 text-left text-size-label text-marinho hover:bg-faixa"
                    onClick={() =>
                      void runHeaderAction(
                        () => onSetAiPaused(true),
                        ptBR.conversations.aiPausedSuccess,
                      )
                    }
                    role="menuitem"
                    type="button"
                  >
                    {ptBR.conversations.pauseAi}
                  </button>
                ) : null}
                <button
                  className="block w-full rounded-control px-3 py-2 text-left text-size-label text-marinho hover:bg-faixa"
                  onClick={() =>
                    void runHeaderAction(
                      () =>
                        onSetInbox(
                          conversation.inbox === 'sales' ? 'other' : 'sales',
                        ),
                      conversation.inbox === 'sales'
                        ? ptBR.conversations.inboxOtherSuccess
                        : ptBR.conversations.inboxSalesSuccess,
                    )
                  }
                  role="menuitem"
                  type="button"
                >
                  {conversation.inbox === 'sales'
                    ? ptBR.conversations.moveToOtherInbox
                    : ptBR.conversations.moveToSalesInbox}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>
      {threadToast ? (
        <p
          className="shrink-0 border-b border-fio bg-branco px-5 py-2 text-size-caption text-alerta"
          role="alert"
        >
          {threadToast}
        </p>
      ) : null}

      {isReconnecting ? (
        <p className="shrink-0 border-b border-fio bg-branco px-5 py-1 text-meta text-texto2">
          {ptBR.conversations.reconnecting}
        </p>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          aria-hidden="true"
          className="conversation-doodles pointer-events-none absolute inset-0 bg-marinho/7"
          data-slot="conversation-pattern"
        />
        <div
          aria-label="Mensagens"
          className="relative min-h-0 flex-1 overflow-y-auto px-10 py-3"
          data-layout-scroll
          onScroll={(event) => {
            const element = event.currentTarget;
            const distanceFromBottom = Math.max(
              0,
              element.scrollHeight - element.scrollTop - element.clientHeight,
            );
            const wasAtBottom = stickToBottomRef.current;
            const isAtBottom =
              distanceFromBottom <= conversationReadBottomThresholdPx;
            stickToBottomRef.current = isAtBottom;
            onScrollDistanceChange(distanceFromBottom);
            if (isAtBottom && !wasAtBottom) {
              onReachedBottom(distanceFromBottom);
            }
            if (element.scrollTop < 60 && hasMoreMessages) {
              void loadOlder();
            }
          }}
          ref={scrollRef}
          role="log"
        >
          {loadingOlder ? (
            <p className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-full bg-branco px-3 py-1 text-meta text-texto2 shadow-sm">
              {ptBR.conversations.message.loadingOlder}
            </p>
          ) : null}
          {messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-size-label text-texto2">
              {ptBR.conversations.noMessages}
            </div>
          ) : (
            messages.map((message, index) => {
              if (message.type === 'reaction') return null;

              const day = formatMessageDay(message.created_at, new Date(now));
              const previousDay =
                index > 0
                  ? formatMessageDay(
                      messages[index - 1]?.created_at,
                      new Date(now),
                    )
                  : null;
              const showDay = day !== previousDay;

              if (message.sender_kind === 'system') {
                return (
                  <div key={message.id}>
                    {showDay ? <DaySeparator label={day} /> : null}
                    <div className="flex justify-center py-1">
                      <p className="max-w-full rounded-control bg-faixa/70 px-2.5 py-1 text-center text-size-caption font-medium text-texto2">
                        {message.body}
                      </p>
                    </div>
                  </div>
                );
              }

              const outgoing = message.direction === 'out';
              const kind = messageKind(message);
              const KindIcon = kind?.icon;
              const label = senderLabel(message, currentUserName);
              const deleted = Boolean(message.deleted_at);
              const canEdit = canEditMessage(
                message,
                currentUserId,
                now,
                canManageAllMessages,
              );
              const canDelete = canDeleteMessage(
                message,
                currentUserId,
                now,
                canManageAllMessages,
              );
              const canReply = Boolean(
                message.provider_message_id && !composerDisabled && !deleted,
              );
              const canReact = Boolean(message.provider_message_id && !deleted);
              const copyText = message.body ?? message.caption;
              const canCopy = Boolean(copyText?.trim()) && !deleted;
              const canForward =
                !deleted &&
                [
                  'text',
                  'image',
                  'video',
                  'audio',
                  'document',
                  'location',
                ].includes(message.type) &&
                (!['image', 'video', 'audio', 'document'].includes(
                  message.type,
                ) ||
                  (message.media_status === 'ready' &&
                    Boolean(message.media_path)));
              const canShowMessageActions = true;
              const storeReaction = (message.reactions ?? []).find(
                ({ actor_kind }) => actor_kind === 'store',
              );
              const reactionCounts = new Map<
                string,
                { count: number; store: boolean }
              >();
              for (const reaction of message.reactions ?? []) {
                const current = reactionCounts.get(reaction.emoji) ?? {
                  count: 0,
                  store: false,
                };
                reactionCounts.set(reaction.emoji, {
                  count: current.count + 1,
                  store: current.store || reaction.actor_kind === 'store',
                });
              }
              const deletedLabel =
                message.deleted_by_kind === 'user' &&
                message.deleted_by?.full_name
                  ? ptBR.conversations.message.deletedBy.replace(
                      '{name}',
                      message.deleted_by.full_name,
                    )
                  : ptBR.conversations.message.deleted;
              const hasMedia = [
                'image',
                'video',
                'audio',
                'document',
                'sticker',
              ].includes(message.type);
              const sticker = message.type === 'sticker';

              return (
                <div key={message.id}>
                  {showDay ? <DaySeparator label={day} /> : null}
                  <div
                    className={`flex py-1 ${
                      outgoing ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <article
                      data-message-id={message.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setMessageMenuId(message.id);
                      }}
                      onTouchCancel={endLongPress}
                      onTouchEnd={endLongPress}
                      onTouchMove={moveLongPress}
                      onTouchStart={(event) =>
                        startLongPress(event, message.id)
                      }
                      className={`group relative max-w-message-outgoing transition-shadow ${
                        highlightedMessageId === message.id
                          ? 'ring-2 ring-marinho'
                          : ''
                      } ${
                        sticker
                          ? 'bg-transparent p-0'
                          : `rounded-bubble px-3 py-2 text-marinho ${
                              outgoing ? 'bg-faixa' : 'bg-branco'
                            }`
                      } touch-pan-y select-none`}
                    >
                      {!deleted && label ? (
                        <p className="mb-1 text-size-caption font-semibold text-texto2">
                          {label}
                        </p>
                      ) : null}
                      {!deleted &&
                      (message.quoted_message_id ||
                        message.quoted_provider_message_id) ? (
                        <QuotedMessageBlock
                          contactName={name}
                          loadedQuoted={
                            message.quoted_message_id
                              ? messagesById.get(message.quoted_message_id)
                              : undefined
                          }
                          message={message}
                          onJump={jumpToMessage}
                          outgoing={outgoing}
                        />
                      ) : null}
                      {canShowMessageActions &&
                      editingMessageId !== message.id ? (
                        <div
                          className={`absolute right-1 top-1 z-10 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 ${
                            messageMenuId === message.id ? 'opacity-100' : ''
                          }`}
                        >
                          <button
                            aria-expanded={messageMenuId === message.id}
                            aria-haspopup="menu"
                            aria-label={
                              ptBR.conversations.message.messageActions
                            }
                            className={`inline-flex size-8 items-center justify-center rounded-control text-texto2 hover:text-marinho ${
                              outgoing ? 'bg-faixa' : 'bg-branco'
                            }`}
                            onClick={() => {
                              endLongPress();
                              setMessageMenuId((openId) =>
                                openId === message.id ? null : message.id,
                              );
                            }}
                            type="button"
                          >
                            <ChevronDown aria-hidden="true" size={15} />
                          </button>
                          {messageMenuId === message.id ? (
                            <div
                              className="message-action-menu absolute right-0 top-full z-20 w-72 max-w-viewport-dialog overflow-y-auto rounded-control border border-fio bg-branco p-1 shadow-floating"
                              role="menu"
                            >
                              {!deleted && canReact ? (
                                <>
                                  <div
                                    aria-label="Reações"
                                    className="flex w-full flex-nowrap justify-between p-1"
                                    role="group"
                                  >
                                    {reactionEmojis.map((emoji) => (
                                      <button
                                        aria-label={`Reagir com ${emoji}`}
                                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-control text-size-body hover:bg-faixa focus-visible:outline-none focus-visible:shadow-focus"
                                        key={emoji}
                                        onClick={() => {
                                          setMessageMenuId(null);
                                          void onReactToMessage(
                                            message,
                                            storeReaction?.emoji === emoji
                                              ? ''
                                              : emoji,
                                          ).catch(() =>
                                            notify.error(
                                              ptBR.conversations.actionError,
                                            ),
                                          );
                                        }}
                                        role="menuitem"
                                        type="button"
                                      >
                                        {emoji}
                                      </button>
                                    ))}
                                  </div>
                                  {storeReaction ? (
                                    <button
                                      className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                      onClick={() => {
                                        setMessageMenuId(null);
                                        void onReactToMessage(
                                          message,
                                          '',
                                        ).catch(() =>
                                          notify.error(
                                            ptBR.conversations.actionError,
                                          ),
                                        );
                                      }}
                                      role="menuitem"
                                      type="button"
                                    >
                                      <X aria-hidden="true" size={15} />
                                      {
                                        ptBR.conversations.message
                                          .removeReaction
                                      }
                                    </button>
                                  ) : null}
                                </>
                              ) : null}
                              {canReply ? (
                                <button
                                  className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                  onClick={() => {
                                    onReply?.({
                                      id: message.id,
                                      conversation_id: message.conversation_id,
                                      direction: message.direction,
                                      sender_kind: message.sender_kind,
                                      type: message.type,
                                      body: message.body ?? null,
                                      caption: message.caption ?? null,
                                    });
                                    setMessageMenuId(null);
                                    composerRef.current?.focus();
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <Reply aria-hidden="true" size={15} />
                                  {ptBR.conversations.message.reply}
                                </button>
                              ) : null}
                              {canCopy ? (
                                <button
                                  className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                  onClick={() => {
                                    setMessageMenuId(null);
                                    void copyMessage(message);
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <ClipboardCopy aria-hidden="true" size={15} />
                                  {ptBR.conversations.message.copy}
                                </button>
                              ) : null}
                              {canForward ? (
                                <button
                                  className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                  onClick={() => {
                                    setMessageMenuId(null);
                                    setForwardSearch('');
                                    setForwardTarget(null);
                                    setForwardMessageId(message.id);
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <Forward aria-hidden="true" size={15} />
                                  {ptBR.conversations.message.forward}
                                </button>
                              ) : null}
                              {canEdit ? (
                                <button
                                  className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                  onClick={() => beginEdit(message)}
                                  role="menuitem"
                                  type="button"
                                >
                                  <Pencil aria-hidden="true" size={15} />
                                  {ptBR.conversations.message.edit}
                                </button>
                              ) : null}
                              {canDelete ? (
                                <button
                                  className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-alerta hover:bg-alerta-fundo"
                                  onClick={() => {
                                    setMessageMenuId(null);
                                    setDeleteMessageId(message.id);
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <Trash2 aria-hidden="true" size={15} />
                                  {ptBR.conversations.message.deleteForEveryone}
                                </button>
                              ) : null}
                              <button
                                className="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-size-caption text-marinho hover:bg-faixa"
                                onClick={() => {
                                  setMessageMenuId(null);
                                  setDeletedOriginal(null);
                                  setOriginalRequested(false);
                                  setInfoMessageId(message.id);
                                }}
                                role="menuitem"
                                type="button"
                              >
                                <Info aria-hidden="true" size={15} />
                                {ptBR.conversations.message.messageInfo}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      {editingMessageId === message.id ? (
                        <div className="min-w-56 space-y-2">
                          {message.type !== 'text' && hasMedia ? (
                            <ConversationMediaContent
                              message={message}
                              onDownloadDocument={onDownloadDocument}
                              onOpenImage={(imageMessage) =>
                                setLightboxMessageId(imageMessage.id)
                              }
                              onRefresh={onRefreshMedia}
                            />
                          ) : null}
                          <Textarea
                            aria-label={ptBR.conversations.message.edit}
                            autoFocus
                            className="min-h-16 resize-y bg-branco text-size-body"
                            maxLength={message.type === 'text' ? 4096 : 1024}
                            onChange={(event) =>
                              setEditDraft(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (
                                event.key === 'Enter' &&
                                (event.nativeEvent.isComposing ||
                                  event.keyCode === 229)
                              ) {
                                return;
                              }
                              if (event.key === 'Escape') {
                                event.preventDefault();
                                event.stopPropagation();
                                cancelEdit();
                              } else if (
                                event.key === 'Enter' &&
                                !event.shiftKey
                              ) {
                                event.preventDefault();
                                void saveEdit(message);
                              }
                            }}
                            value={editDraft}
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-size-caption text-texto2 hover:bg-branco"
                              disabled={savingEdit}
                              onClick={cancelEdit}
                              type="button"
                            >
                              <X aria-hidden="true" size={13} />
                              {ptBR.conversations.message.cancel}
                            </button>
                            <button
                              className="inline-flex items-center gap-1 rounded-control bg-marinho px-2 py-1 text-size-caption font-medium text-branco disabled:opacity-50"
                              disabled={savingEdit || !editDraft.trim()}
                              onClick={() => void saveEdit(message)}
                              type="button"
                            >
                              <Check aria-hidden="true" size={13} />
                              {ptBR.conversations.message.save}
                            </button>
                          </div>
                        </div>
                      ) : deleted ? (
                        <p className="flex items-center gap-1.5 text-size-caption italic text-texto2">
                          <Trash2 aria-hidden="true" size={14} />
                          {deletedLabel}
                        </p>
                      ) : message.localFile ? (
                        <div className="min-w-48">
                          <p className="max-w-64 truncate text-size-label">
                            {message.localFile.name}
                          </p>
                          <div
                            aria-label="Progresso do envio"
                            aria-valuemax={100}
                            aria-valuemin={0}
                            aria-valuenow={message.uploadProgress ?? 0}
                            className="mt-2 h-1.5 overflow-hidden rounded-full bg-fio"
                            role="progressbar"
                          >
                            <div
                              className="h-full bg-marinho transition-width"
                              style={{
                                width: `${message.uploadProgress ?? 0}%`,
                              }}
                            />
                          </div>
                          <p className="mt-1 text-meta text-texto2">
                            {message.uploadError
                              ? ptBR.conversations.message.failed
                              : formatUploadProgress(
                                  message.uploadProgress ?? 0,
                                )}
                          </p>
                        </div>
                      ) : message.type === 'location' ? (
                        <LocationCard message={message} />
                      ) : hasMedia ? (
                        <ConversationMediaContent
                          message={message}
                          onDownloadDocument={onDownloadDocument}
                          onOpenImage={(imageMessage) =>
                            setLightboxMessageId(imageMessage.id)
                          }
                          onRefresh={onRefreshMedia}
                        />
                      ) : kind && KindIcon ? (
                        <div className="flex items-center gap-2 text-size-body">
                          <KindIcon
                            aria-hidden="true"
                            className="shrink-0 text-texto2"
                            size={17}
                          />
                          <span>{kind.label}</span>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap break-words text-size-body">
                          {message.body}
                        </p>
                      )}
                      {!deleted &&
                      (message.type === 'image' ||
                        message.type === 'video' ||
                        message.type === 'document') &&
                      message.caption ? (
                        <p className="mt-1 whitespace-pre-wrap break-words text-size-body">
                          {message.caption}
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center gap-1 text-meta text-texto2">
                        {message.edited_at ? (
                          <span
                            title={new Intl.DateTimeFormat('pt-BR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            }).format(new Date(message.edited_at))}
                          >
                            {ptBR.conversations.message.edited}
                          </span>
                        ) : null}
                        <time>{formatMessageTime(message.created_at)}</time>
                        {outgoing ? (
                          <MessageStatus
                            message={message}
                            onRetry={() => void onRetry(message)}
                          />
                        ) : null}
                      </div>
                      {!deleted && reactionCounts.size > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {Array.from(reactionCounts.entries()).map(
                            ([emoji, reaction]) => {
                              const label = `${emoji} ${reaction.count}`;
                              const className = `inline-flex min-h-8 items-center gap-1 rounded-full border border-fio bg-branco px-2 text-size-caption ${
                                reaction.store ? 'text-marinho' : 'text-texto2'
                              }`;

                              if (
                                !reactionEmojis.some(
                                  (reactionEmoji) => reactionEmoji === emoji,
                                )
                              ) {
                                return (
                                  <span
                                    aria-label={label}
                                    className={className}
                                    key={emoji}
                                    role="img"
                                  >
                                    <span>{emoji}</span>
                                    <span>{reaction.count}</span>
                                  </span>
                                );
                              }

                              return (
                                <button
                                  aria-label={label}
                                  className={className}
                                  key={emoji}
                                  onClick={() =>
                                    void onReactToMessage(
                                      message,
                                      reaction.store ? '' : emoji,
                                    ).catch(() =>
                                      notify.error(
                                        ptBR.conversations.actionError,
                                      ),
                                    )
                                  }
                                  type="button"
                                >
                                  <span>{emoji}</span>
                                  <span>{reaction.count}</span>
                                </button>
                              );
                            },
                          )}
                        </div>
                      ) : null}
                      {message.error === 'edit_failed' ? (
                        <p className="mt-1 text-right text-size-caption text-alerta">
                          {ptBR.conversations.message.editFailed}
                        </p>
                      ) : null}
                    </article>
                  </div>
                </div>
              );
            })
          )}
        </div>
        {newMessagesCount > 0 ? (
          <button
            className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-marinho px-4 py-2 text-size-caption font-medium text-branco shadow-md"
            onClick={jumpToLatest}
            type="button"
          >
            {newMessagesCount} novas mensagens ↓
          </button>
        ) : null}
      </div>

      <Dialog
        onOpenChange={(open) => {
          if (!open) setLightboxMessageId(null);
        }}
        open={Boolean(lightboxMessage)}
      >
        {lightboxMessage?.media_signed_url ? (
          <DialogContent className="flex max-h-dialog max-w-viewport-dialog flex-col items-center justify-center gap-3 border-0 bg-transparent p-3 shadow-none">
            <DialogTitle className="sr-only">
              Visualização da imagem
            </DialogTitle>
            <NextImage
              alt={lightboxMessage.caption ?? ''}
              className="max-h-chat-viewport w-auto max-w-full object-contain"
              height={1200}
              onError={() => void onRefreshMedia(lightboxMessage)}
              src={lightboxMessage.media_signed_url}
              unoptimized
              width={1200}
            />
            <a
              className="rounded-control bg-branco px-4 py-2 text-size-label font-medium text-marinho"
              download={
                lightboxMessage.media_path?.split('/').at(-1) ?? 'imagem'
              }
              href={lightboxMessage.media_signed_url}
              rel="noreferrer"
              target="_blank"
            >
              {ptBR.conversations.message.download}
            </a>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setDeleteMessageId(null);
          }
        }}
        open={Boolean(deleteMessage)}
      >
        {deleteMessage ? (
          <DialogContent>
            <DialogTitle>
              {ptBR.conversations.message.deleteConfirmation}
            </DialogTitle>
            <p className="text-size-label text-texto2">
              {deleteMessage.body ?? deleteMessage.caption ?? ''}
            </p>
            <div className="flex justify-end gap-2">
              <button
                className="min-h-10 rounded-control px-3 text-size-caption text-texto2 hover:bg-fundo"
                onClick={() => setDeleteMessageId(null)}
                type="button"
              >
                {ptBR.conversations.message.cancel}
              </button>
              <button
                className="inline-flex min-h-10 items-center gap-2 rounded-control bg-alerta px-3 text-size-caption font-medium text-branco hover:bg-alerta-hover"
                onClick={() => {
                  void onDeleteMessage(deleteMessage)
                    .then(() => {
                      setDeleteMessageId(null);
                      notify.success(ptBR.conversations.message.deleteSuccess);
                    })
                    .catch(() => notify.error(ptBR.conversations.actionError));
                }}
                type="button"
              >
                <Trash2 aria-hidden="true" size={15} />
                {ptBR.conversations.message.deleteConfirm}
              </button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setForwardMessageId(null);
            setForwardTarget(null);
          }
        }}
        open={Boolean(forwardMessageRecord)}
      >
        {forwardMessageRecord ? (
          <DialogContent>
            <DialogTitle>{ptBR.conversations.message.forwardTitle}</DialogTitle>
            <input
              aria-label={ptBR.conversations.message.forwardSearch}
              className="min-h-10 w-full rounded-control border border-fio bg-branco px-3 text-size-label text-marinho focus-visible:outline-none focus-visible:shadow-focus"
              onChange={(event) => {
                setForwardTarget(null);
                setForwardSearch(event.target.value);
              }}
              placeholder={ptBR.conversations.message.forwardSearch}
              value={forwardSearch}
            />
            <div className="max-h-select-content overflow-y-auto">
              {loadingForwardTargets ? (
                <p className="px-2 py-3 text-size-caption text-texto2">
                  Carregando conversas…
                </p>
              ) : forwardTargets.length === 0 ? (
                <p className="px-2 py-3 text-size-caption text-texto2">
                  Nenhuma conversa encontrada.
                </p>
              ) : (
                forwardTargets.map((target) => {
                  const targetName =
                    target.contact?.name ??
                    target.contact?.phone_e164 ??
                    'Contato';
                  return (
                    <button
                      aria-pressed={forwardTarget?.id === target.id}
                      className={`flex min-h-10 w-full items-center rounded-control px-3 text-left text-size-label ${
                        forwardTarget?.id === target.id
                          ? 'bg-faixa text-marinho'
                          : 'text-texto2 hover:bg-fundo'
                      }`}
                      key={target.id}
                      onClick={() => setForwardTarget(target)}
                      type="button"
                    >
                      {targetName}
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                className="min-h-10 rounded-control px-3 text-size-caption text-texto2 hover:bg-fundo"
                onClick={() => setForwardMessageId(null)}
                type="button"
              >
                {ptBR.conversations.message.cancel}
              </button>
              {forwardTarget ? (
                <button
                  className="min-h-10 rounded-control bg-marinho px-3 text-size-caption font-medium text-branco hover:bg-marinho-hover"
                  onClick={() => {
                    void onForwardMessage(
                      forwardMessageRecord,
                      forwardTarget.id,
                    )
                      .then(() => {
                        setForwardMessageId(null);
                        setForwardTarget(null);
                        notify.success(ptBR.conversations.message.forwarded);
                      })
                      .catch(() =>
                        notify.error(ptBR.conversations.actionError),
                      );
                  }}
                  type="button"
                >
                  {ptBR.conversations.message.forwardConfirm}
                </button>
              ) : null}
            </div>
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setInfoMessageId(null);
            setDeletedOriginal(null);
            setOriginalRequested(false);
          }
        }}
        open={Boolean(infoMessage)}
      >
        {infoMessage ? (
          <DialogContent>
            <DialogTitle>{ptBR.conversations.message.messageInfo}</DialogTitle>
            <dl className="space-y-2 text-size-label">
              {infoMessage.direction === 'out' ? (
                <>
                  <div>
                    <dt className="font-medium text-marinho">
                      {ptBR.conversations.message.sentAt}
                    </dt>
                    <dd className="text-texto2">
                      {formatMessageInfoTime(infoMessage.sent_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-marinho">
                      {ptBR.conversations.message.deliveredAt}
                    </dt>
                    <dd className="text-texto2">
                      {formatMessageInfoTime(infoMessage.delivered_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-marinho">
                      {ptBR.conversations.message.readAt}
                    </dt>
                    <dd className="text-texto2">
                      {formatMessageInfoTime(infoMessage.read_at)}
                    </dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt className="font-medium text-marinho">
                    {ptBR.conversations.message.receivedAt}
                  </dt>
                  <dd className="text-texto2">
                    {formatMessageInfoTime(
                      infoMessage.wa_timestamp ?? infoMessage.created_at,
                    )}
                  </dd>
                </div>
              )}
              {infoMessage.edited_at ? (
                <div>
                  <dt className="font-medium text-marinho">
                    {ptBR.conversations.message.editedAt}
                  </dt>
                  <dd className="text-texto2">
                    {formatMessageInfoTime(infoMessage.edited_at)}
                  </dd>
                </div>
              ) : null}
            </dl>
            {canViewDeletedMessages && infoMessage.deleted_at ? (
              <div className="space-y-3 border-t border-fio pt-3">
                <button
                  className="min-h-10 rounded-control px-3 text-size-caption font-medium text-marinho hover:bg-fundo"
                  disabled={loadingDeletedOriginal}
                  onClick={() => {
                    if (deletedOriginal) {
                      setDeletedOriginal(null);
                      setOriginalRequested(false);
                      return;
                    }
                    setOriginalRequested(true);
                    setLoadingDeletedOriginal(true);
                    void onLoadDeletedOriginal(infoMessage.id)
                      .then(setDeletedOriginal)
                      .catch(() => notify.error(ptBR.conversations.actionError))
                      .finally(() => setLoadingDeletedOriginal(false));
                  }}
                  type="button"
                >
                  {loadingDeletedOriginal
                    ? 'Carregando…'
                    : ptBR.conversations.message.viewOriginal}
                </button>
                {originalRequested &&
                !loadingDeletedOriginal &&
                !deletedOriginal ? (
                  <p className="text-size-caption text-texto2">
                    {ptBR.conversations.message.originalContentUnavailable}
                  </p>
                ) : null}
                {deletedOriginal ? (
                  <div className="max-h-select-content space-y-2 overflow-y-auto text-size-caption text-texto2">
                    {deletedOriginal.body ? (
                      <p className="whitespace-pre-wrap">
                        {deletedOriginal.body}
                      </p>
                    ) : null}
                    {deletedOriginal.caption ? (
                      <p className="whitespace-pre-wrap">
                        {deletedOriginal.caption}
                      </p>
                    ) : null}
                    {deletedOriginal.transcript ? (
                      <p className="whitespace-pre-wrap">
                        {deletedOriginal.transcript}
                      </p>
                    ) : null}
                    {deletedOriginal.location ? (
                      <p>{JSON.stringify(deletedOriginal.location)}</p>
                    ) : null}
                    {deletedOriginal.media_path ||
                    deletedOriginal.source_media ||
                    deletedOriginal.saved_file ? (
                      <div>
                        <p>
                          {deletedOriginal.media_file_name ??
                            deletedOriginal.saved_file?.file_name ??
                            (
                              deletedOriginal.media_path ??
                              deletedOriginal.source_media?.storage_path ??
                              deletedOriginal.saved_file?.storage_path
                            )
                              ?.split('/')
                              .at(-1)}
                          {(deletedOriginal.media_mime ??
                          deletedOriginal.source_media?.mime ??
                          deletedOriginal.saved_file?.mime)
                            ? ` · ${
                                deletedOriginal.media_mime ??
                                deletedOriginal.source_media?.mime ??
                                deletedOriginal.saved_file?.mime
                              }`
                            : ''}
                          {deletedOriginal.media_size !== null
                            ? ` · ${formatMediaSize(deletedOriginal.media_size)}`
                            : ''}
                          {deletedOriginal.media_duration_s !== null
                            ? ` · ${formatMediaDuration(deletedOriginal.media_duration_s)}`
                            : ''}
                        </p>
                        {deletedOriginal.media_signed_url ? (
                          <a
                            className="font-medium text-marinho underline"
                            href={deletedOriginal.media_signed_url}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {ptBR.conversations.message.openOriginalMedia}
                          </a>
                        ) : null}
                      </div>
                    ) : null}
                    {Array.isArray(deletedOriginal.edited_body_history) &&
                    deletedOriginal.edited_body_history.length > 0 ? (
                      <details>
                        <summary className="cursor-pointer font-medium text-marinho">
                          {ptBR.conversations.message.editHistory}
                        </summary>
                        <pre className="mt-1 whitespace-pre-wrap">
                          {JSON.stringify(
                            deletedOriginal.edited_body_history,
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </DialogContent>
        ) : null}
      </Dialog>

      {contact?.opt_out && !taskDraft && !showAssistedRun ? (
        <p
          className="shrink-0 bg-branco px-5 pb-2 pt-3 text-center text-size-label text-texto2"
          role="note"
        >
          {ptBR.conversations.message.optOutNotice}
        </p>
      ) : null}
      {showAssistedCompletion && assistedCompletion ? (
        <div className="shrink-0 border-t border-fio bg-fundo px-4 py-3">
          <p
            className="text-size-label font-semibold text-marinho"
            role="status"
          >
            {ptBR.conversations.assistedSend.completed(
              assistedCompletion.sent,
              assistedCompletion.skipped,
            )}
          </p>
          <Link
            className="mt-1 inline-block text-size-caption font-medium text-marinho underline underline-offset-2"
            href={`/contatos/listas/${assistedCompletion.listId}`}
          >
            {ptBR.conversations.assistedSend.backToList}
          </Link>
        </div>
      ) : null}
      {showAssistedRun && assistedRun && assistedItem ? (
        <div className="shrink-0 border-t border-fio bg-fundo px-4 py-3">
          <p className="text-size-label font-semibold text-marinho">
            {ptBR.conversations.assistedSend.banner(
              assistedRun.listName,
              assistedRun.index + 1,
              assistedRun.items.length,
            )}
          </p>
          {assistedOptedOut ? (
            <p className="mt-1 text-size-label text-texto2" role="note">
              {ptBR.conversations.assistedSend.optedOut}
            </p>
          ) : null}
          {assistedItemSent ? (
            <p
              className="mt-1 text-size-label font-medium text-marinho"
              role="status"
            >
              {ptBR.conversations.assistedSend.sent}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {assistedOptedOut ? (
              <Button
                disabled={assistedSendPending}
                onClick={onAssistedSkip}
                type="button"
              >
                {ptBR.conversations.assistedSend.skip}
              </Button>
            ) : assistedItemSent ? (
              assistedRun.index < assistedRun.items.length - 1 ? (
                <Button
                  disabled={assistedSendPending}
                  onClick={onAssistedNext}
                  type="button"
                >
                  {ptBR.conversations.assistedSend.next}
                </Button>
              ) : null
            ) : (
              <Button
                disabled={assistedSendPending}
                onClick={onAssistedSkip}
                type="button"
                variant="secondary"
              >
                {ptBR.conversations.assistedSend.skip}
              </Button>
            )}
            {!assistedOptedOut ? (
              <Button
                disabled={assistedSendPending}
                onClick={onEndAssistedRun}
                type="button"
                variant="ghost"
              >
                {ptBR.conversations.assistedSend.end}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {disqualifiedReasonLabel ? (
        <div className="shrink-0 border-t border-fio bg-fundo px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className="text-size-label font-semibold text-marinho"
              role="status"
            >
              {ptBR.conversations.disqualified.banner(disqualifiedReasonLabel)}
            </p>
            {disqualifiedFarewellTemplate && !taskDraft && !showAssistedRun ? (
              <Button
                disabled={composerDisabled}
                onClick={() =>
                  composerRef.current?.setDraft(disqualifiedFarewellTemplate)
                }
                size="sm"
                type="button"
                variant="secondary"
              >
                {ptBR.conversations.disqualified.farewellButton}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      <MessageComposer
        conversationId={conversation.id}
        disabled={composerDisabled}
        initialDraft={taskDraft?.body ?? assistedDraft}
        initialAttachments={taskDraft?.attachments}
        onClearReply={onClearReply}
        onCompleteTask={onCompleteTask}
        onDiscardTask={onDiscardTask}
        onSend={onSend}
        onSendMedia={onSendMedia}
        onSendGallery={onSendGallery}
        quickReplyContext={quickReplyContext}
        replyTarget={activeReplyTarget}
        ref={composerRef}
        taskActionPending={taskActionPending}
        taskOptedOut={Boolean(
          taskDraft && (taskDraft.optedOut || contact?.opt_out),
        )}
        taskTitle={taskDraft?.title}
      />
    </section>
  );
}
