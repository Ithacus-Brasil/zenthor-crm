'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { RotateCcw, Search, Send } from 'lucide-react';
import { runAiTestTurnAction } from '@/app/(app)/ia/test-chat-actions';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ptBR } from '@/lib/i18n/pt-BR';

type TranscriptMessage = {
  role: 'customer' | 'ai';
  text: string;
};

type ThreadItem =
  | {
      kind: 'message';
      role: 'customer' | 'ai';
      text: string;
      annotations: string[];
    }
  | { kind: 'error'; text: string };

type SimulatedContact = {
  name: string | null;
  nameFromProfile: boolean;
  city: string | null;
  modelInterestProductId: string | null;
  inGoiania: boolean | null;
  purchaseType: 'own_use' | 'resale' | 'wholesale' | 'rental' | null;
  paymentInterest: ('pix' | 'credit_card' | 'financing' | 'other')[];
  colorInterest: string | null;
  usage: 'work' | 'leisure' | 'both' | null;
  dailyDistanceKm: number | null;
};

function emptyContact(): SimulatedContact {
  return {
    name: null,
    nameFromProfile: false,
    city: null,
    modelInterestProductId: null,
    inGoiania: null,
    purchaseType: null,
    paymentInterest: [],
    colorInterest: null,
    usage: null,
    dailyDistanceKm: null,
  };
}

function actionErrorMessage(error: string): string {
  const errors = ptBR.aiSettings.testChat.errors;
  return errors[error as keyof typeof errors] ?? errors.invalid_input;
}

function PanelContents({
  enabled,
  transcript,
  thread,
  waiting,
  composer,
  handoffNotice,
  onClear,
  onComposerChange,
  onKeyDown,
  onSend,
}: {
  enabled: boolean;
  transcript: TranscriptMessage[];
  thread: ThreadItem[];
  waiting: boolean;
  composer: string;
  handoffNotice: string | null;
  onClear: () => void;
  onComposerChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSend: (event?: FormEvent<HTMLFormElement>) => void;
}) {
  const copy = ptBR.aiSettings.testChat;
  const scrollRef = useRef<HTMLDivElement>(null);
  const atLimit = transcript.length >= 40;
  const composerDisabled = waiting || atLimit || handoffNotice !== null;

  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [thread, waiting]);

  return (
    <section
      aria-label={copy.title}
      className="flex h-full min-h-0 flex-col bg-branco text-marinho"
      data-testid="ai-test-chat-panel"
    >
      <header className="flex items-center justify-between gap-2 border-b border-fio px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-size-card-subtitle font-semibold">
            {copy.title}
          </h2>
          <p className="mt-0.5 text-size-caption text-texto2">
            {copy.subtitle}
          </p>
        </div>
        <button
          className="flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 text-size-caption font-medium text-texto2 transition-colors hover:bg-fundo hover:text-marinho focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          disabled={waiting}
          onClick={onClear}
          type="button"
        >
          <RotateCcw aria-hidden="true" size={14} />
          {copy.clear}
        </button>
      </header>
      {!enabled ? (
        <p className="border-b border-fio bg-faixa px-5 py-2 text-size-caption text-marinho">
          {copy.disabledNotice}
        </p>
      ) : null}
      <div
        aria-live="polite"
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-fundo p-4"
        data-testid="ai-test-chat-thread"
        ref={scrollRef}
      >
        {thread.length === 0 ? (
          <p className="my-auto text-center text-size-label text-texto2">
            {copy.empty}
          </p>
        ) : (
          thread.map((item, index) =>
            item.kind === 'error' ? (
              <p
                className="py-1 text-center text-size-caption text-alerta"
                key={`error-${index}`}
                role="status"
              >
                {item.text}
              </p>
            ) : (
              <div
                className={`flex ${
                  item.role === 'customer' ? 'justify-start' : 'justify-end'
                }`}
                key={`message-${index}`}
              >
                <div
                  className={`max-w-chat-response rounded-bubble px-3 py-2 text-size-label text-marinho ${
                    item.role === 'customer' ? 'bg-branco' : 'bg-faixa'
                  }`}
                  data-role={item.role}
                >
                  {item.text ? (
                    <p className="whitespace-pre-wrap break-words">
                      {item.text}
                    </p>
                  ) : null}
                  {item.annotations.length > 0 ? (
                    <div
                      className={item.text ? 'mt-1 space-y-0.5' : 'space-y-0.5'}
                    >
                      {item.annotations.map((annotation, annotationIndex) => (
                        <p
                          className="flex items-start gap-1 text-size-caption font-medium text-texto2"
                          key={`${annotationIndex}-${annotation}`}
                        >
                          <Search
                            aria-hidden="true"
                            className="mt-0.5 shrink-0"
                            size={12}
                          />
                          <span>{annotation}</span>
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ),
          )
        )}
        {handoffNotice ? (
          <p className="py-1 text-center text-size-caption text-texto2">
            {handoffNotice}
          </p>
        ) : null}
        {waiting ? (
          <p className="text-center text-size-caption text-texto2">
            {copy.typing}
          </p>
        ) : null}
        {atLimit ? (
          <p className="text-center text-size-caption text-texto2">
            {copy.atLimit}
          </p>
        ) : null}
      </div>
      <form
        className="flex items-end gap-2.5 bg-branco px-4 py-3"
        onSubmit={(event) => onSend(event)}
      >
        <Textarea
          aria-label={copy.composerPlaceholder}
          className="max-h-32 min-h-9 resize-none rounded-pill-field border-transparent bg-fundo px-3.5 py-2 text-size-label enabled:hover:border-fio disabled:bg-fundo"
          disabled={composerDisabled}
          maxLength={2000}
          onChange={(event) => onComposerChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={copy.composerPlaceholder}
          rows={1}
          value={composer}
        />
        <Button
          aria-label={copy.send}
          className="size-9 shrink-0 rounded-full"
          disabled={composerDisabled || composer.length === 0}
          iconOnly={Send}
          type="submit"
        />
      </form>
    </section>
  );
}

export function AiTestChatPanel({
  enabled,
  visible,
}: {
  enabled: boolean;
  visible: boolean;
}) {
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [contact, setContact] = useState<SimulatedContact>(emptyContact);
  const [sessionId, setSessionId] = useState('');
  const [composer, setComposer] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const copy = ptBR.aiSettings.testChat;

  useEffect(() => {
    if (!visible) setDrawerOpen(false);
  }, [visible]);

  function clear() {
    setTranscript([]);
    setThread([]);
    setContact(emptyContact());
    setSessionId(globalThis.crypto.randomUUID());
    setComposer('');
    setHandoffNotice(null);
  }

  async function send(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const text = composer.trim();
    if (
      !text ||
      text.length > 2000 ||
      waiting ||
      handoffNotice !== null ||
      transcript.length >= 40
    ) {
      return;
    }

    const nextTranscript = [...transcript, { role: 'customer' as const, text }];
    const activeSessionId = sessionId || globalThis.crypto.randomUUID();
    setSessionId(activeSessionId);
    setTranscript(nextTranscript);
    setThread((items) => [
      ...items,
      { kind: 'message', role: 'customer', text, annotations: [] },
    ]);
    setComposer('');
    setWaiting(true);

    try {
      const result = await runAiTestTurnAction({
        sessionId: activeSessionId,
        transcript: nextTranscript,
        contact,
      });
      if (!result.ok) {
        setThread((items) => [
          ...items,
          { kind: 'error', text: actionErrorMessage(result.error) },
        ]);
        return;
      }

      if (result.handoff) setHandoffNotice(copy.handoffComplete);
      setContact({
        name: result.contact.name,
        nameFromProfile: result.contact.nameFromProfile,
        city: result.contact.city,
        modelInterestProductId: result.contact.modelInterest?.productId ?? null,
        inGoiania: result.contact.inGoiania,
        purchaseType: result.contact.purchaseType,
        paymentInterest: result.contact.paymentInterest,
        colorInterest: result.contact.colorInterest,
        usage: result.contact.usage,
        dailyDistanceKm: result.contact.dailyDistanceKm,
      });
      setTranscript((items) => [
        ...items,
        ...result.messages.map((message) => ({
          role: 'ai' as const,
          text: message,
        })),
      ]);
      setThread((items) => {
        const replies: ThreadItem[] = result.messages.map((message, index) => ({
          kind: 'message' as const,
          role: 'ai' as const,
          text: message,
          annotations:
            index === result.messages.length - 1 ? result.annotations : [],
        }));
        if (result.messages.length === 0 && result.annotations.length > 0) {
          replies.push({
            kind: 'message',
            role: 'ai',
            text: '',
            annotations: result.annotations,
          });
        }
        if (result.error) replies.push({ kind: 'error', text: result.error });
        return [...items, ...replies];
      });
    } catch {
      setThread((items) => [
        ...items,
        { kind: 'error', text: actionErrorMessage('provider_error') },
      ]);
    } finally {
      setWaiting(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  const panelContents = (
    <PanelContents
      composer={composer}
      enabled={enabled}
      handoffNotice={handoffNotice}
      onClear={clear}
      onComposerChange={setComposer}
      onKeyDown={onKeyDown}
      onSend={send}
      thread={thread}
      transcript={transcript}
      waiting={waiting}
    />
  );

  return (
    <>
      <aside
        aria-hidden={!visible}
        className={`hidden h-full w-test-chat-panel shrink-0 border-l border-fio bg-branco xl:flex ${
          visible ? '' : 'xl:hidden'
        }`}
      >
        {panelContents}
      </aside>
      <div className="xl:hidden">
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          {visible ? (
            <SheetTrigger asChild>
              <Button
                className="fixed bottom-4 right-4 z-30 shadow-floating max-md:mobile-fab-offset"
                variant="primary"
              >
                {copy.title}
              </Button>
            </SheetTrigger>
          ) : null}
          {visible ? (
            <SheetContent
              aria-label={copy.title}
              className="w-chat-popover max-w-full p-0"
              closeLabel={copy.clear}
              side="right"
            >
              <SheetTitle className="sr-only">{copy.title}</SheetTitle>
              <SheetDescription className="sr-only">
                {copy.subtitle}
              </SheetDescription>
              {panelContents}
            </SheetContent>
          ) : null}
        </Sheet>
      </div>
    </>
  );
}
