'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ptBR } from '@/lib/i18n/pt-BR';

type MessageComposerProps = {
  conversationId: string;
  disabled: boolean;
  onSend: (body: string) => Promise<void>;
};

export function MessageComposer({
  conversationId,
  disabled,
  onSend,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }, [conversationId]);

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

  return (
    <form
      className="flex shrink-0 items-end gap-3 border-t border-fio bg-branco px-4 py-3"
      onSubmit={handleSubmit}
    >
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
        placeholder={ptBR.conversations.message.placeholder}
        ref={textareaRef}
        rows={1}
        value={value}
      />
      <Button
        aria-label={ptBR.conversations.message.send}
        className="size-10 shrink-0 rounded-full p-0"
        disabled={disabled || !value.trim()}
        size="icon"
        type="submit"
      >
        <Send aria-hidden="true" size={17} strokeWidth={2} />
      </Button>
    </form>
  );
}
