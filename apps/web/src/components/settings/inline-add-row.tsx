'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import type { FormActionState } from '@/lib/forms';

type InlineAddRowProps = {
  addLabel: string;
  errorMessage: string;
  label: string;
  onAdd: (value: string) => Promise<FormActionState>;
  successMessage: string;
};

export function InlineAddRow({
  addLabel,
  errorMessage,
  label,
  onAdd,
  successMessage,
}: InlineAddRowProps) {
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function cancel() {
    setOpen(false);
    setValue('');
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextValue = value.trim();
    if (!nextValue || pending) return;

    startTransition(async () => {
      try {
        const result = await onAdd(nextValue);
        const fieldError = Object.values(result?.fieldErrors ?? {})
          .flat()
          .find(Boolean);
        const actionError = result?.error ?? fieldError;
        if (actionError) {
          notify.error(actionError);
          return;
        }

        setValue('');
        inputRef.current?.focus();
        notify.success(successMessage);
        router.refresh();
      } catch {
        notify.error(errorMessage);
      }
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  }

  if (!open) {
    return (
      <Button
        iconLeft={Plus}
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="ghost"
      >
        {addLabel}
      </Button>
    );
  }

  return (
    <form className="flex min-h-13 items-center gap-2" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={inputId}>
        {label}
      </label>
      <Input
        autoComplete="off"
        className="min-w-0 flex-1"
        disabled={pending}
        id={inputId}
        onChange={(event) => setValue(event.currentTarget.value)}
        onKeyDown={onKeyDown}
        ref={inputRef}
        required
        value={value}
      />
      <Button disabled={pending} size="sm" type="submit">
        {ptBR.settings.listActions.add}
      </Button>
      <Button
        disabled={pending}
        onClick={cancel}
        size="sm"
        type="button"
        variant="ghost"
      >
        {ptBR.settings.listActions.cancel}
      </Button>
    </form>
  );
}
