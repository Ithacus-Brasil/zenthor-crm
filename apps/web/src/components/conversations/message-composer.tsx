'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  CornerUpLeft,
  FileText,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Plus,
  Send,
  Video,
  X,
  Zap,
} from 'lucide-react';
import NextImage from 'next/image';
import { Button } from '@/components/ui/button';
import { InfoStrip } from '@/components/ui/modal';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip } from '@/components/ui/tooltip';
import { ComposerIconButton } from '@/components/conversations/composer-icon-button';
import { InventoryGalleryPicker } from '@/components/conversations/inventory-gallery-picker';
import { useHoldToRecord } from '@/components/conversations/use-hold-to-record';
import {
  VoiceLockHint,
  VoiceRecordingBar,
  type VoiceBarMode,
} from '@/components/conversations/voice-recording-bar';
import { QuickReplyPreview } from '@/components/quick-reply-preview';
import {
  classifyMediaFile,
  mediaTrayCapacity,
  mediaTrayReducer,
  preferredVoiceMimeType,
  type MediaAttachment,
  type MediaTrayItem,
} from '@/lib/conversations/media';
import type { ConversationPickerSendItem } from '@/lib/inventory/gallery';
import {
  quotedAuthorLabel,
  quotedMessageSnippet,
  type ConversationReplyTarget,
} from '@/lib/conversations/quote';
import {
  collapseQuickReplySpaces,
  detectSlashToken,
  filterQuickReplies,
  insertQuickReplySlash,
  quickReplyPopoverReducer,
  resolveQuickReply,
  type QuickReplyContext,
  type QuickReplyRow,
  type SlashToken,
} from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

export type MessageComposerHandle = {
  addFiles: (files: readonly File[]) => void;
  focus: () => void;
  setDraft: (text: string) => void;
};

type MediaSendKind = 'tray' | 'voice';

type MessageComposerProps = {
  conversationId: string;
  disabled: boolean;
  onSend: (
    body: string,
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  onSendMedia: (
    attachments: readonly MediaAttachment[],
    caption: string,
    signal: AbortSignal,
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  onSendGallery?: (
    items: readonly ConversationPickerSendItem[],
    replyTarget?: ConversationReplyTarget | null,
  ) => Promise<boolean | void>;
  quickReplyContext?: QuickReplyContext;
  replyTarget?: ConversationReplyTarget | null;
  onClearReply?: (messageId: string) => void;
  initialDraft?: string | null;
  initialAttachments?: readonly ConversationPickerSendItem[];
  onDiscardTask?: () => void;
  onCompleteTask?: () => Promise<void>;
  taskActionPending?: boolean;
  taskOptedOut?: boolean;
  taskTitle?: string | null;
};

type ActiveRecording = {
  chunks: BlobPart[];
  intent: 'cancel' | 'ready' | 'send';
  recorder: MediaRecorder;
  startedAt: number;
  stream: MediaStream;
};

type ReadyVoiceNote = {
  file: File;
  durationS: number;
};

/** How long the slide-to-cancel trash animation plays. */
const CANCEL_ANIMATION_MS = 800;

async function ignoreGallerySend() {}

function attachmentKey(item: ConversationPickerSendItem) {
  return item.selectionKind === 'photo'
    ? `photo:${item.id}`
    : `saved_file:${item.savedFileId}`;
}

const initialQuickReplyPopoverState = {
  open: false,
  highlightedIndex: 0,
};

const MAX_RECORDING_MS = 5 * 60 * 1000;

function createPreview(file: File) {
  if (!file.type.startsWith('image/') || !URL.createObjectURL) return null;

  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

function releasePreview(item: MediaTrayItem) {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
}

export const MessageComposer = forwardRef<
  MessageComposerHandle,
  MessageComposerProps
>(function MessageComposer(
  {
    conversationId,
    disabled,
    onSend,
    onSendMedia,
    onSendGallery = ignoreGallerySend,
    quickReplyContext = {},
    replyTarget = null,
    onClearReply,
    initialDraft,
    initialAttachments,
    onDiscardTask,
    onCompleteTask,
    taskActionPending = false,
    taskOptedOut = false,
    taskTitle,
  },
  ref,
) {
  const initialAttachmentsKey = (initialAttachments ?? [])
    .map(attachmentKey)
    .join('|');
  const initialAttachmentsRef = useRef(initialAttachments);
  const [value, setValue] = useState(initialDraft ?? '');
  const [preloadedAttachments, setPreloadedAttachments] = useState<
    ConversationPickerSendItem[]
  >(() => [...(initialAttachments ?? [])]);
  const [sendingText, setSendingText] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [readyVoice, setReadyVoice] = useState<ReadyVoiceNote | null>(null);
  const [cancelAnimating, setCancelAnimating] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [quickReplies, setQuickReplies] = useState<QuickReplyRow[]>([]);
  const [quickRepliesLoading, setQuickRepliesLoading] = useState(false);
  const [slashToken, setSlashToken] = useState<SlashToken | null>(null);
  const [quickReplyPopover, dispatchQuickReplyPopover] = useReducer(
    quickReplyPopoverReducer,
    initialQuickReplyPopoverState,
  );
  const [activeMediaBatches, setActiveMediaBatches] = useState<
    Map<string, MediaSendKind>
  >(() => new Map());
  const [toast, setToast] = useState<string | null>(null);
  const [tray, dispatchTray] = useReducer(mediaTrayReducer, {
    items: [],
    caption: '',
  });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replyTargetRef = useRef(replyTarget);
  useEffect(() => {
    replyTargetRef.current = replyTarget;
  }, [replyTarget]);
  const mediaBatchControllersRef = useRef(new Map<string, AbortController>());
  const mediaBatchIdsByKindRef = useRef(new Map<MediaSendKind, string>());
  const recordingRef = useRef<ActiveRecording | null>(null);
  const cancelAnimationTimerRef = useRef<number | null>(null);
  const recordingRequestRef = useRef(0);
  const mountedRef = useRef(false);
  const conversationIdRef = useRef(conversationId);
  const previewUrlsRef = useRef(new Set<string>());
  const toastTimerRef = useRef<number | null>(null);
  const quickRepliesLoadedRef = useRef(false);
  const quickRepliesLoadRef = useRef<Promise<void> | null>(null);
  const quickRepliesClientRef = useRef<ReturnType<typeof createClient> | null>(
    null,
  );
  conversationIdRef.current = conversationId;
  const sendingMedia = activeMediaBatches.size > 0;
  const sendingVoice = Array.from(activeMediaBatches.values()).includes(
    'voice',
  );
  const matchingQuickReplies = useMemo(
    () => filterQuickReplies(quickReplies, slashToken?.query ?? ''),
    [quickReplies, slashToken],
  );

  function createMediaBatch(kind: MediaSendKind) {
    const id = crypto.randomUUID();
    const controller = new AbortController();
    mediaBatchControllersRef.current.set(id, controller);
    mediaBatchIdsByKindRef.current.set(kind, id);
    setActiveMediaBatches((current) => new Map(current).set(id, kind));
    return { id, controller };
  }

  function finishMediaBatch(id: string) {
    mediaBatchControllersRef.current.delete(id);
    for (const [kind, batchId] of mediaBatchIdsByKindRef.current) {
      if (batchId === id) mediaBatchIdsByKindRef.current.delete(kind);
    }
    if (mountedRef.current) {
      setActiveMediaBatches((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    }
  }

  function abortMediaBatch(kind: MediaSendKind) {
    const id = mediaBatchIdsByKindRef.current.get(kind);
    if (id) mediaBatchControllersRef.current.get(id)?.abort();
  }

  const abortAllMediaBatches = useCallback(() => {
    mediaBatchControllersRef.current.forEach((controller) =>
      controller.abort(),
    );
    mediaBatchControllersRef.current.clear();
    mediaBatchIdsByKindRef.current.clear();
    if (mountedRef.current) setActiveMediaBatches(new Map());
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const closeQuickReplies = useCallback(() => {
    setSlashToken(null);
    dispatchQuickReplyPopover({ type: 'close' });
  }, []);

  const loadQuickReplies = useCallback(() => {
    if (quickRepliesLoadedRef.current || quickRepliesLoadRef.current !== null) {
      return;
    }

    setQuickRepliesLoading(true);
    const supabase = quickRepliesClientRef.current ?? createClient();
    quickRepliesClientRef.current = supabase;
    const pending = (async () => {
      const { data, error } = await supabase
        .from('quick_replies')
        .select('id, shortcut, title, body, kind, active, position')
        .eq('kind', 'quick_reply')
        .eq('active', true)
        .order('position')
        .order('title');
      if (error) throw error;
      quickRepliesLoadedRef.current = true;
      setQuickReplies(data ?? []);
    })()
      .catch(() => showToast(ptBR.conversations.quickReplies.loadError))
      .finally(() => {
        quickRepliesLoadRef.current = null;
        setQuickRepliesLoading(false);
      });
    quickRepliesLoadRef.current = pending;
  }, [showToast]);

  function updateSlashToken(nextValue: string, caret: number) {
    const token = detectSlashToken(nextValue, caret);
    setSlashToken(token);
    if (token) {
      dispatchQuickReplyPopover({ type: 'open' });
      loadQuickReplies();
    } else {
      dispatchQuickReplyPopover({ type: 'close' });
    }
  }

  function openQuickReplies() {
    const textarea = textareaRef.current;
    const result = insertQuickReplySlash(
      value,
      textarea?.selectionStart ?? value.length,
    );
    setValue(result.value);
    setSlashToken(result.token);
    setGalleryOpen(false);
    dispatchQuickReplyPopover({ type: 'open' });
    loadQuickReplies();
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      if (result.inserted) {
        textareaRef.current.setSelectionRange(
          result.token.end,
          result.token.end,
        );
      }
    });
  }

  function selectQuickReply(reply: QuickReplyRow) {
    if (!slashToken) return;
    const resolved = resolveQuickReply(reply.body, quickReplyContext);
    const body = collapseQuickReplySpaces(resolved.text);
    const nextValue =
      value.slice(0, slashToken.start) + body + value.slice(slashToken.end);
    const caret = slashToken.start + body.length;
    setValue(nextValue);
    closeQuickReplies();
    setGalleryOpen(false);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(caret, caret);
      resizeTextarea(textareaRef.current);
    });
  }

  const clearTray = useCallback(() => {
    previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    previewUrlsRef.current.clear();
    dispatchTray({ type: 'reset' });
  }, []);

  const addFiles = useCallback(
    (files: readonly File[]) => {
      if (disabled || files.length === 0) return;

      const capacity = mediaTrayCapacity(tray.items.length, files.length);
      const additions: MediaTrayItem[] = [];
      const errors: string[] = [];

      files.forEach((file) => {
        if (additions.length >= capacity.acceptedCount) {
          errors.push(`${file.name}: máximo de 10 arquivos por envio`);
          return;
        }

        try {
          const { type } = classifyMediaFile(file);
          const previewUrl = createPreview(file);
          if (previewUrl) previewUrlsRef.current.add(previewUrl);
          additions.push({
            id: crypto.randomUUID(),
            file,
            type,
            previewUrl,
          });
        } catch (error) {
          errors.push(
            error instanceof Error
              ? error.message
              : `${file.name}: formato não suportado`,
          );
        }
      });

      if (additions.length > 0) {
        dispatchTray({ type: 'add', items: additions });
        setTrayOpen(true);
      }
      if (errors.length > 0) showToast(errors[0]!);
    },
    [disabled, showToast, tray.items.length],
  );

  const focus = useCallback(() => textareaRef.current?.focus(), []);
  const setDraft = useCallback((text: string) => {
    setValue(text);
    setSlashToken(null);
    dispatchQuickReplyPopover({ type: 'close' });
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      resizeTextarea(textarea);
      textarea.focus();
    });
  }, []);
  useImperativeHandle(ref, () => ({ addFiles, focus, setDraft }), [
    addFiles,
    focus,
    setDraft,
  ]);

  useEffect(() => {
    initialAttachmentsRef.current = initialAttachments;
  }, [initialAttachments]);

  useEffect(() => {
    recordingRequestRef.current += 1;
    setValue(initialDraft ?? '');
    setPreloadedAttachments([...(initialAttachmentsRef.current ?? [])]);
    setGalleryOpen(false);
    closeQuickReplies();
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    abortAllMediaBatches();
    setRecording(false);
    setRecordingMs(0);
    setReadyVoice(null);
    clearTray();
    setTrayOpen(false);
    const active = recordingRef.current;
    if (active) {
      active.intent = 'cancel';
      if (active.recorder.state !== 'inactive') active.recorder.stop();
      active.stream.getTracks().forEach((track) => track.stop());
      recordingRef.current = null;
    }
  }, [
    abortAllMediaBatches,
    clearTray,
    closeQuickReplies,
    conversationId,
    initialAttachmentsKey,
    initialDraft,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    const mediaBatchControllers = mediaBatchControllersRef.current;
    const mediaBatchIdsByKind = mediaBatchIdsByKindRef.current;
    const previewUrls = previewUrlsRef.current;
    return () => {
      mountedRef.current = false;
      recordingRequestRef.current += 1;
      mediaBatchControllers.forEach((controller) => controller.abort());
      mediaBatchControllers.clear();
      mediaBatchIdsByKind.clear();
      const active = recordingRef.current;
      if (active) {
        active.intent = 'cancel';
        recordingRef.current = null;
        if (active.recorder.state !== 'inactive') active.recorder.stop();
        active.stream.getTracks().forEach((track) => track.stop());
      }
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (cancelAnimationTimerRef.current !== null) {
        window.clearTimeout(cancelAnimationTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!recording) return;

    const interval = window.setInterval(() => {
      const active = recordingRef.current;
      if (!active) return;

      const elapsed = Math.min(MAX_RECORDING_MS, Date.now() - active.startedAt);
      setRecordingMs(elapsed);
      if (
        elapsed >= MAX_RECORDING_MS &&
        active.intent === 'cancel' &&
        active.recorder.state !== 'inactive'
      ) {
        active.intent = 'ready';
        active.recorder.stop();
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [recording]);

  function resizeTextarea(target: HTMLTextAreaElement) {
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 128)}px`;
  }

  async function submitMessage() {
    const body = value.trim();
    const attachments = [...preloadedAttachments];
    if ((!body && attachments.length === 0) || disabled || sendingText) return;

    setSendingText(true);
    try {
      if (body) {
        const sent = replyTarget
          ? await onSend(body, replyTarget)
          : await onSend(body);
        if (sent === false) return;
        if (replyTarget) onClearReply?.(replyTarget.id);
        setValue('');
        if (textareaRef.current) textareaRef.current.style.height = 'auto';
      }

      if (attachments.length > 0) {
        const sent =
          !body && replyTarget
            ? await onSendGallery(attachments, replyTarget)
            : await onSendGallery(attachments);
        if (sent === false) return;
        setPreloadedAttachments([]);
        if (!body && replyTarget) onClearReply?.(replyTarget.id);
        if (!body && initialAttachments?.length && onCompleteTask) {
          await onCompleteTask();
        }
      }
    } catch {
      showToast('Não foi possível enviar a mensagem.');
    } finally {
      setSendingText(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value.trim() && preloadedAttachments.length === 0) {
      textareaRef.current?.focus();
      return;
    }
    void submitMessage();
  }

  function removeTrayItem(item: MediaTrayItem) {
    releasePreview(item);
    if (item.previewUrl) previewUrlsRef.current.delete(item.previewUrl);
    dispatchTray({ type: 'remove', id: item.id });
  }

  function cancelTray() {
    abortMediaBatch('tray');
    clearTray();
    setTrayOpen(false);
  }

  async function sendTray() {
    if (disabled || sendingMedia || tray.items.length === 0) return;

    const { id, controller } = createMediaBatch('tray');
    try {
      const sent = await onSendMedia(
        tray.items.map(({ file, type, durationS }) => ({
          file,
          type,
          ...(durationS === undefined ? {} : { durationS }),
        })),
        tray.caption,
        controller.signal,
        ...(replyTarget ? [replyTarget] : []),
      );
      if (sent !== false && replyTarget) onClearReply?.(replyTarget.id);
      if (!controller.signal.aborted) {
        clearTray();
        setTrayOpen(false);
      }
    } catch (error) {
      if (
        !controller.signal.aborted ||
        (error instanceof Error && error.message === 'media_cleanup_failed')
      ) {
        showToast('Não foi possível enviar os arquivos.');
      }
    } finally {
      finishMediaBatch(id);
    }
  }

  function sendVoiceFile(file: File, durationS: number) {
    const { id, controller } = createMediaBatch('voice');
    const target = replyTargetRef.current;
    void onSendMedia(
      [{ file, type: 'audio', durationS }],
      '',
      controller.signal,
      ...(target ? [target] : []),
    )
      .then((sent) => {
        if (sent !== false && target) onClearReply?.(target.id);
      })
      .catch((error: unknown) => {
        if (
          !controller.signal.aborted ||
          (error instanceof Error && error.message === 'media_cleanup_failed')
        ) {
          showToast('Não foi possível enviar o áudio.');
        }
      })
      .finally(() => {
        finishMediaBatch(id);
      });
  }

  async function startRecording() {
    if (disabled || sendingVoice || typeof MediaRecorder === 'undefined')
      return;

    const requestToken = ++recordingRequestRef.current;
    const requestedConversationId = conversationIdRef.current;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (
        !mountedRef.current ||
        requestToken !== recordingRequestRef.current ||
        requestedConversationId !== conversationIdRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const preferredMime = preferredVoiceMimeType((mimeType) =>
        MediaRecorder.isTypeSupported(mimeType),
      );
      const recorder = new MediaRecorder(stream, {
        audioBitsPerSecond: 32_000,
        ...(preferredMime ? { mimeType: preferredMime } : {}),
      });
      const active: ActiveRecording = {
        chunks: [],
        intent: 'cancel',
        recorder,
        startedAt: Date.now(),
        stream,
      };
      recordingRef.current = active;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) active.chunks.push(event.data);
      };
      recorder.onstop = () => {
        active.stream.getTracks().forEach((track) => track.stop());
        if (recordingRef.current !== active) return;
        recordingRef.current = null;
        setRecording(false);
        const durationS = Math.min(
          MAX_RECORDING_MS / 1000,
          Math.max(0, (Date.now() - active.startedAt) / 1000),
        );
        setRecordingMs(durationS * 1000);

        const firstChunk = active.chunks.find(
          (chunk): chunk is Blob => chunk instanceof Blob,
        );
        const mimeType = recorder.mimeType || firstChunk?.type || 'audio/webm';
        const extension = mimeType.includes('ogg') ? 'ogg' : 'webm';
        const file = new File(active.chunks, `audio.${extension}`, {
          type: mimeType,
        });
        if (active.intent === 'ready') {
          setReadyVoice({ file, durationS });
        } else if (active.intent === 'send') {
          sendVoiceFile(file, durationS);
        }
      };
      recorder.start();
      setRecordingMs(0);
      setRecording(true);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      if (
        !mountedRef.current ||
        requestToken !== recordingRequestRef.current ||
        requestedConversationId !== conversationIdRef.current
      ) {
        return;
      }
      const denied =
        error instanceof DOMException &&
        (error.name === 'NotAllowedError' ||
          error.name === 'PermissionDeniedError');
      showToast(
        denied
          ? ptBR.conversations.message.permissionForMicrophone
          : ptBR.conversations.message.recordingUnavailable,
      );
    }
  }

  function sendRecording() {
    if (readyVoice) {
      const ready = readyVoice;
      setReadyVoice(null);
      sendVoiceFile(ready.file, ready.durationS);
      return;
    }

    const active = recordingRef.current;
    if (!active || active.recorder.state === 'inactive') return;
    active.intent = 'send';
    active.recorder.stop();
  }

  function cancelRecording() {
    recordingRequestRef.current += 1;
    const active = recordingRef.current;
    if (active) {
      active.intent = 'cancel';
      if (active.recorder.state !== 'inactive') active.recorder.stop();
      active.stream.getTracks().forEach((track) => track.stop());
      recordingRef.current = null;
    }
    abortMediaBatch('voice');
    setReadyVoice(null);
    setRecording(false);
    setRecordingMs(0);
  }

  function playCancelAnimation() {
    setCancelAnimating(true);
    if (cancelAnimationTimerRef.current !== null) {
      window.clearTimeout(cancelAnimationTimerRef.current);
    }
    cancelAnimationTimerRef.current = window.setTimeout(() => {
      cancelAnimationTimerRef.current = null;
      setCancelAnimating(false);
    }, CANCEL_ANIMATION_MS);
  }

  const {
    gesture,
    handlers: holdHandlers,
    isGestureClick,
  } = useHoldToRecord({
    disabled: disabled || sendingVoice,
    onClickStart: () => void startRecording(),
    onHoldStart: () => void startRecording(),
    onLock: () => {},
    onRelease: () => {
      // Released before the microphone opened (permission prompt, slow
      // device): there is nothing to send, so drop the pending start.
      if (!recordingRef.current && !readyVoice) {
        cancelRecording();
        return;
      }
      sendRecording();
    },
    onSlideCancel: () => {
      cancelRecording();
      playCancelAnimation();
    },
    onTooShort: () => {
      cancelRecording();
      showToast(ptBR.conversations.message.holdToRecord);
    },
  });

  function handleSendAudioClick() {
    if (isGestureClick()) return;
    sendRecording();
  }

  const hasDraft = value.trim().length > 0 || preloadedAttachments.length > 0;
  const voiceMode: VoiceBarMode | null = cancelAnimating
    ? 'cancelling'
    : gesture
      ? 'holding'
      : recording
        ? 'locked'
        : readyVoice
          ? 'ready'
          : sendingVoice
            ? 'sending'
            : null;
  const actionMode: 'mic' | 'send' | 'send-audio' | 'busy' =
    voiceMode === 'holding'
      ? 'mic'
      : voiceMode === 'locked' || voiceMode === 'ready'
        ? 'send-audio'
        : voiceMode
          ? 'busy'
          : hasDraft
            ? 'send'
            : 'mic';
  const actionLabel =
    actionMode === 'send'
      ? ptBR.conversations.message.send
      : actionMode === 'mic'
        ? ptBR.conversations.message.recordAudio
        : ptBR.conversations.message.sendAudio;
  const actionDisabled =
    actionMode === 'send'
      ? disabled || sendingText
      : actionMode === 'mic'
        ? disabled || sendingVoice
        : actionMode === 'send-audio'
          ? disabled || (!recording && !readyVoice)
          : true;

  return (
    <div className="relative shrink-0 bg-branco">
      {taskTitle && !taskOptedOut ? (
        <div className="px-4 pt-3">
          <InfoStrip>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                Mensagem da tarefa &quot;{taskTitle}&quot; — revise antes de
                enviar.
              </span>
              <Button
                className="shrink-0 px-0 text-size-caption font-semibold underline underline-offset-2"
                onClick={() => {
                  setValue('');
                  onDiscardTask?.();
                }}
                type="button"
                variant="ghost"
              >
                Descartar.
              </Button>
            </div>
          </InfoStrip>
        </div>
      ) : null}
      {toast ? (
        <p
          className="absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 rounded-control bg-marinho px-4 py-2 text-size-caption font-medium text-branco shadow-floating"
          role="alert"
        >
          {toast}
        </p>
      ) : null}

      {quickReplyPopover.open ? (
        <section
          aria-label={ptBR.conversations.quickReplies.title}
          className="absolute bottom-full left-4 z-40 mb-2 max-h-80 w-message-popover overflow-y-auto rounded-card border border-fio bg-branco p-2"
          role="listbox"
        >
          {quickRepliesLoading ? (
            <p className="p-3 text-size-label text-texto2" role="status">
              {ptBR.conversations.quickReplies.loading}
            </p>
          ) : matchingQuickReplies.length === 0 ? (
            <p className="p-3 text-size-label text-texto2">
              {ptBR.conversations.quickReplies.empty}
            </p>
          ) : (
            matchingQuickReplies.map((reply, index) => (
              <button
                aria-selected={quickReplyPopover.highlightedIndex === index}
                className={`block w-full rounded-control px-3 py-2 text-left ${
                  quickReplyPopover.highlightedIndex === index
                    ? 'bg-faixa'
                    : 'hover:bg-fundo'
                }`}
                key={reply.id}
                onClick={() => selectQuickReply(reply)}
                onMouseDown={(event) => event.preventDefault()}
                role="option"
                type="button"
              >
                <span className="flex items-baseline gap-2">
                  <span className="shrink-0 text-size-caption font-medium text-marinho">
                    /{reply.shortcut}
                  </span>
                  <span className="truncate text-size-caption font-medium text-marinho">
                    {reply.title}
                  </span>
                </span>
                <QuickReplyPreview
                  body={reply.body}
                  className="mt-1"
                  context={quickReplyContext}
                />
              </button>
            ))
          )}
        </section>
      ) : null}

      {trayOpen ? (
        <section
          aria-label="Arquivos para envio"
          className="absolute bottom-full left-4 right-4 z-30 mb-3 rounded-modal border border-fio bg-branco p-4 shadow-floating"
        >
          <div className="flex max-h-48 flex-wrap gap-3 overflow-y-auto">
            {tray.items.map((item) => {
              const Icon =
                item.type === 'video'
                  ? Video
                  : item.type === 'document'
                    ? FileText
                    : ImageIcon;
              return (
                <div
                  className="relative w-composer-attachment shrink-0"
                  key={item.id}
                  title={item.file.name}
                >
                  <div className="flex h-composer-thumbnail items-center justify-center overflow-hidden rounded-control bg-fundo">
                    {item.previewUrl ? (
                      <NextImage
                        alt=""
                        className="h-full w-full object-cover"
                        height={76}
                        src={item.previewUrl}
                        unoptimized
                        width={104}
                      />
                    ) : (
                      <Icon
                        aria-hidden="true"
                        className="text-texto2"
                        size={24}
                      />
                    )}
                  </div>
                  <button
                    aria-label={`Remover ${item.file.name}`}
                    className="absolute -right-2 -top-2 flex size-8 items-center justify-center rounded-full bg-marinho text-branco"
                    disabled={sendingMedia}
                    onClick={() => removeTrayItem(item)}
                    type="button"
                  >
                    <X aria-hidden="true" size={14} />
                  </button>
                  <p className="mt-1 truncate text-meta text-texto2">
                    {item.file.name}
                  </p>
                </div>
              );
            })}
            {tray.items.length < 10 ? (
              <button
                aria-label={ptBR.conversations.message.addFiles}
                className="flex h-composer-thumbnail w-composer-thumbnail items-center justify-center rounded-control border border-dashed border-fio text-texto2 hover:bg-fundo"
                disabled={sendingMedia}
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                <Plus aria-hidden="true" size={20} />
              </button>
            ) : null}
          </div>

          <Textarea
            aria-label={ptBR.conversations.message.captionOptional}
            className="mt-3 min-h-10 resize-none rounded-control bg-branco px-3 py-2 text-size-label"
            disabled={sendingMedia}
            onChange={(event) =>
              dispatchTray({
                type: 'setCaption',
                caption: event.target.value,
              })
            }
            placeholder={ptBR.conversations.message.captionOptional}
            rows={1}
            value={tray.caption}
          />

          <div className="mt-3 flex justify-end gap-2">
            <Button onClick={cancelTray} type="button" variant="secondary">
              {ptBR.conversations.message.cancel}
            </Button>
            <Button
              disabled={disabled || sendingMedia || tray.items.length === 0}
              onClick={() => void sendTray()}
              type="button"
            >
              {sendingMedia
                ? 'Enviando…'
                : tray.items.every((item) => item.type === 'image')
                  ? `Enviar ${tray.items.length} ${
                      tray.items.length === 1 ? 'foto' : 'fotos'
                    }`
                  : `Enviar ${tray.items.length} ${
                      tray.items.length === 1 ? 'arquivo' : 'arquivos'
                    }`}
            </Button>
          </div>
        </section>
      ) : null}

      {taskOptedOut ? (
        <div className="space-y-3 px-4 py-4">
          <InfoStrip>
            Este contato não aceita mensagens pelo WhatsApp.
          </InfoStrip>
          <Button
            disabled={taskActionPending}
            onClick={() => void onCompleteTask?.()}
            type="button"
          >
            {taskActionPending ? 'Concluindo…' : 'Concluir tarefa'}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-2 py-3 pl-3.5 pr-3.5 sm:pr-5"
          onSubmit={handleSubmit}
        >
          <input
            className="sr-only"
            multiple
            onChange={(event) => {
              if (event.currentTarget.files) {
                addFiles(Array.from(event.currentTarget.files));
              }
              event.currentTarget.value = '';
            }}
            ref={fileInputRef}
            type="file"
          />
          {replyTarget ? (
            <div className="flex min-w-0 items-center gap-2 rounded-control border-l-4 border-marinho bg-faixa px-2 py-1.5">
              <CornerUpLeft
                aria-hidden="true"
                className="shrink-0 text-marinho"
                size={14}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-size-caption font-semibold text-marinho">
                  {ptBR.conversations.message.replyingTo.replace(
                    '{name}',
                    quotedAuthorLabel(
                      replyTarget,
                      quickReplyContext.contactName ?? 'Contato',
                    ),
                  )}
                </span>
                <span className="block truncate text-size-caption text-texto2">
                  {quotedMessageSnippet(replyTarget)}
                </span>
              </span>
              <button
                aria-label={ptBR.conversations.message.cancelReply}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-control text-texto2 hover:bg-branco hover:text-marinho"
                onClick={() => onClearReply?.(replyTarget.id)}
                type="button"
              >
                <X aria-hidden="true" size={15} />
              </button>
            </div>
          ) : null}
          {preloadedAttachments.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-size-label font-semibold text-marinho">
                {ptBR.conversations.message.automaticImages}
              </p>
              <div className="flex flex-wrap gap-2">
                {preloadedAttachments.map((item) => {
                  const key = attachmentKey(item);
                  const label =
                    item.selectionKind === 'photo'
                      ? `${item.productBrand} ${item.productModel}`
                      : item.title;
                  return (
                    <div className="relative" key={key}>
                      {item.signedUrl ? (
                        <NextImage
                          alt={label}
                          className="size-16 rounded-control object-cover"
                          height={64}
                          src={item.signedUrl}
                          unoptimized
                          width={64}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="flex size-16 items-center justify-center rounded-control bg-faixa text-marinho"
                        >
                          <ImageIcon aria-hidden="true" size={20} />
                        </span>
                      )}
                      <button
                        aria-label={ptBR.conversations.message.removeImage}
                        className="absolute -right-1 -top-1 inline-flex size-7 items-center justify-center rounded-control bg-marinho text-branco hover:bg-faixa hover:text-marinho"
                        onClick={() =>
                          setPreloadedAttachments((current) =>
                            current.filter(
                              (attachment) => attachmentKey(attachment) !== key,
                            ),
                          )
                        }
                        type="button"
                      >
                        <X aria-hidden="true" size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            {voiceMode ? (
              <VoiceRecordingBar
                disabled={disabled}
                gesture={gesture}
                mode={voiceMode}
                onCancel={cancelRecording}
                recordingMs={recordingMs}
              />
            ) : (
              <div className="flex min-w-0 flex-1 items-end rounded-3xl bg-fundo px-1 transition-shadow focus-within:shadow-focus-input">
                <div className="flex h-10 shrink-0 items-center">
                  <ComposerIconButton
                    active={quickReplyPopover.open}
                    aria-expanded={quickReplyPopover.open}
                    className="hover:bg-branco"
                    disabled={disabled}
                    icon={Zap}
                    label={ptBR.conversations.quickReplies.open}
                    onClick={openQuickReplies}
                  />
                </div>
                <textarea
                  aria-label={ptBR.conversations.message.placeholder}
                  className="max-h-32 min-h-10 min-w-0 flex-1 resize-none border-0 bg-transparent px-1.5 py-2.5 text-body text-marinho outline-none placeholder:text-texto2 disabled:cursor-not-allowed disabled:text-texto2"
                  data-slot="textarea"
                  disabled={disabled || sendingText}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    setValue(nextValue);
                    updateSlashToken(
                      nextValue,
                      event.target.selectionStart ?? nextValue.length,
                    );
                    resizeTextarea(event.target);
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      (event.nativeEvent.isComposing || event.keyCode === 229)
                    ) {
                      return;
                    }
                    if (
                      quickReplyPopover.open &&
                      event.key === 'Enter' &&
                      event.shiftKey
                    ) {
                      closeQuickReplies();
                      return;
                    }
                    if (quickReplyPopover.open) {
                      if (
                        event.key === 'ArrowDown' ||
                        event.key === 'ArrowUp'
                      ) {
                        event.preventDefault();
                        dispatchQuickReplyPopover({
                          type: 'move',
                          delta: event.key === 'ArrowDown' ? 1 : -1,
                          count: matchingQuickReplies.length,
                        });
                        return;
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        closeQuickReplies();
                        return;
                      }
                      if (event.key === 'Enter' || event.key === 'Tab') {
                        const reply =
                          matchingQuickReplies[
                            quickReplyPopover.highlightedIndex
                          ];
                        if (reply) {
                          event.preventDefault();
                          selectQuickReply(reply);
                        } else if (event.key === 'Enter') {
                          event.preventDefault();
                        } else {
                          closeQuickReplies();
                        }
                        return;
                      }
                    }
                    if (event.key === 'Escape' && replyTarget) {
                      event.preventDefault();
                      onClearReply?.(replyTarget.id);
                      return;
                    }
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing &&
                      event.keyCode !== 229
                    ) {
                      event.preventDefault();
                      void submitMessage();
                    }
                  }}
                  onSelect={(event) =>
                    updateSlashToken(
                      value,
                      event.currentTarget.selectionStart ?? value.length,
                    )
                  }
                  onPaste={(event) => {
                    const itemFiles = Array.from(event.clipboardData.items)
                      .filter((item) => item.kind === 'file')
                      .map((item) => item.getAsFile())
                      .filter((file): file is File => file !== null);
                    const files =
                      itemFiles.length > 0
                        ? itemFiles
                        : Array.from(event.clipboardData.files);
                    if (files.length > 0) {
                      event.preventDefault();
                      addFiles(files);
                    }
                  }}
                  placeholder={ptBR.conversations.message.placeholder}
                  ref={textareaRef}
                  rows={1}
                  value={value}
                />
                <div className="flex h-10 shrink-0 items-center gap-0.5">
                  <ComposerIconButton
                    className="hover:bg-branco"
                    disabled={disabled || sendingMedia}
                    icon={Paperclip}
                    label={ptBR.conversations.message.attach}
                    onClick={() => fileInputRef.current?.click()}
                  />
                  {/* On a phone the gallery steps aside while typing, like
                      WhatsApp's camera icon, so the text keeps its width. */}
                  <span className={cn('contents', hasDraft && 'max-sm:hidden')}>
                    <InventoryGalleryPicker
                      disabled={disabled}
                      onSend={async (items) => {
                        const sent = replyTarget
                          ? await onSendGallery(items, replyTarget)
                          : await onSendGallery(items);
                        if (sent !== false && replyTarget) {
                          onClearReply?.(replyTarget.id);
                        }
                      }}
                      onOpenChange={(open) => {
                        setGalleryOpen(open);
                        if (open) closeQuickReplies();
                      }}
                      onToast={showToast}
                      open={galleryOpen}
                    />
                  </span>
                </div>
              </div>
            )}
            <div className="relative flex shrink-0">
              {gesture ? <VoiceLockHint gesture={gesture} /> : null}
              <Tooltip content={actionLabel}>
                <Button
                  aria-label={actionLabel}
                  className={cn(
                    'relative z-10 size-10 shrink-0 touch-none select-none rounded-full p-0 touch-callout-none pointer-coarse:size-11',
                    !gesture && 'transition-transform',
                  )}
                  disabled={actionDisabled}
                  style={
                    gesture
                      ? {
                          transform: `translate(${gesture.dx}px, ${gesture.dy}px) scale(1.6)`,
                        }
                      : undefined
                  }
                  type={actionMode === 'send' ? 'submit' : 'button'}
                  {...(actionMode === 'mic'
                    ? holdHandlers
                    : actionMode === 'send-audio'
                      ? { onClick: handleSendAudioClick }
                      : {})}
                >
                  {actionMode === 'send' || actionMode === 'send-audio' ? (
                    <Send aria-hidden="true" size={18} />
                  ) : (
                    <Mic aria-hidden="true" size={20} />
                  )}
                </Button>
              </Tooltip>
            </div>
          </div>
        </form>
      )}
    </div>
  );
});
