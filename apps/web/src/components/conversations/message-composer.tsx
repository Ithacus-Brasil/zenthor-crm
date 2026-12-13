'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useReducer,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  FileText,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import NextImage from 'next/image';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  classifyMediaFile,
  formatMediaDuration,
  mediaTrayCapacity,
  mediaTrayReducer,
  preferredVoiceMimeType,
  type MediaAttachment,
  type MediaTrayItem,
} from '@/lib/conversations/media';
import { ptBR } from '@/lib/i18n/pt-BR';

export type MessageComposerHandle = {
  addFiles: (files: readonly File[]) => void;
};

type MediaSendKind = 'tray' | 'voice';

type MessageComposerProps = {
  conversationId: string;
  disabled: boolean;
  onSend: (body: string) => Promise<void>;
  onSendMedia: (
    attachments: readonly MediaAttachment[],
    caption: string,
    signal: AbortSignal,
  ) => Promise<void>;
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
  { conversationId, disabled, onSend, onSendMedia },
  ref,
) {
  const [value, setValue] = useState('');
  const [trayOpen, setTrayOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [readyVoice, setReadyVoice] = useState<ReadyVoiceNote | null>(null);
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
  const mediaBatchControllersRef = useRef(new Map<string, AbortController>());
  const mediaBatchIdsByKindRef = useRef(new Map<MediaSendKind, string>());
  const recordingRef = useRef<ActiveRecording | null>(null);
  const recordingRequestRef = useRef(0);
  const mountedRef = useRef(false);
  const conversationIdRef = useRef(conversationId);
  const previewUrlsRef = useRef(new Set<string>());
  const toastTimerRef = useRef<number | null>(null);
  conversationIdRef.current = conversationId;
  const sendingMedia = activeMediaBatches.size > 0;
  const sendingVoice = Array.from(activeMediaBatches.values()).includes(
    'voice',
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

  useImperativeHandle(ref, () => ({ addFiles }), [addFiles]);

  useEffect(() => {
    recordingRequestRef.current += 1;
    setValue('');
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
  }, [abortAllMediaBatches, clearTray, conversationId]);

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
    if (!body || disabled) return;

    setValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    await onSend(body);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      await onSendMedia(
        tray.items.map(({ file, type, durationS }) => ({
          file,
          type,
          ...(durationS === undefined ? {} : { durationS }),
        })),
        tray.caption,
        controller.signal,
      );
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
    void onSendMedia(
      [{ file, type: 'audio', durationS }],
      '',
      controller.signal,
    )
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

  return (
    <div className="relative shrink-0 border-t border-fio bg-branco">
      {toast ? (
        <p
          className="absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 rounded-control bg-marinho px-4 py-2 text-[12px] font-medium text-branco shadow-floating"
          role="alert"
        >
          {toast}
        </p>
      ) : null}

      {trayOpen ? (
        <section
          aria-label="Arquivos para envio"
          className="absolute bottom-full left-4 right-4 z-30 mb-3 rounded-[16px] border border-fio bg-branco p-4 shadow-floating"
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
                  className="relative w-[104px] shrink-0"
                  key={item.id}
                  title={item.file.name}
                >
                  <div className="flex h-[76px] items-center justify-center overflow-hidden rounded-control bg-fundo">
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
                    className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full bg-marinho text-branco"
                    disabled={sendingMedia}
                    onClick={() => removeTrayItem(item)}
                    type="button"
                  >
                    <X aria-hidden="true" size={14} />
                  </button>
                  <p className="mt-1 truncate text-[11px] text-texto2">
                    {item.file.name}
                  </p>
                </div>
              );
            })}
            {tray.items.length < 10 ? (
              <button
                aria-label={ptBR.conversations.message.addFiles}
                className="flex h-[76px] w-[76px] items-center justify-center rounded-control border border-dashed border-fio text-texto2 hover:bg-fundo"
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
            className="mt-3 min-h-10 resize-none rounded-control bg-fundo px-3 py-2 text-[13px]"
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

      {recording || sendingVoice || readyVoice ? (
        <div className="flex min-h-[64px] items-center gap-3 px-4 py-3">
          <span
            aria-hidden="true"
            className={`size-2.5 shrink-0 rounded-full bg-alerta ${
              recording ? 'animate-pulse' : ''
            }`}
          />
          <span
            aria-label="Duração da gravação"
            className="min-w-10 font-mono text-[13px] text-marinho"
          >
            {formatMediaDuration(recordingMs / 1000)}
          </span>
          {readyVoice ? (
            <span className="flex-1 text-[13px] text-texto2">
              Limite de 5 min atingido
            </span>
          ) : sendingVoice ? (
            <span className="flex-1 text-[13px] text-texto2">Enviando…</span>
          ) : (
            <span className="flex-1 text-[13px] text-texto2">
              Gravando áudio
            </span>
          )}
          <Button
            aria-label={ptBR.conversations.message.cancel}
            className="size-10 shrink-0 rounded-full p-0"
            onClick={cancelRecording}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Trash2 aria-hidden="true" size={17} />
          </Button>
          <Button
            disabled={disabled || (!recording && !readyVoice)}
            onClick={sendRecording}
            type="button"
          >
            {ptBR.conversations.message.sendAudio}
          </Button>
        </div>
      ) : (
        <form
          className="flex items-end gap-2 px-4 py-3"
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
          <Button
            aria-label={ptBR.conversations.message.attach}
            className="size-10 shrink-0 rounded-full p-0"
            disabled={disabled || sendingMedia}
            onClick={() => fileInputRef.current?.click()}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Paperclip aria-hidden="true" size={18} />
          </Button>
          <Textarea
            aria-label={ptBR.conversations.message.placeholder}
            className="max-h-32 min-h-10 resize-none rounded-2xl bg-fundo px-4 py-2.5 text-[14px]"
            disabled={disabled}
            onChange={(event) => {
              setValue(event.target.value);
              resizeTextarea(event.target);
            }}
            onKeyDown={(event) => {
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
          {value.trim() ? (
            <Button
              aria-label={ptBR.conversations.message.send}
              className="size-10 shrink-0 rounded-full p-0"
              disabled={disabled}
              size="icon"
              type="submit"
            >
              <Send aria-hidden="true" size={17} strokeWidth={2} />
            </Button>
          ) : (
            <Button
              aria-label={ptBR.conversations.message.recordAudio}
              className="size-10 shrink-0 rounded-full p-0"
              disabled={disabled || sendingVoice}
              onClick={() => void startRecording()}
              size="icon"
              type="button"
              variant="ghost"
            >
              <Mic aria-hidden="true" size={18} />
            </Button>
          )}
        </form>
      )}
    </div>
  );
});
