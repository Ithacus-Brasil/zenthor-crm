'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import type { FormActionState } from '@/lib/forms';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type InlineEditInputProps = {
  className?: string;
  disabled?: boolean;
  invalidMessage?: string;
  label: string;
  max?: number;
  min?: number;
  name: string;
  onSave: (value: string) => Promise<FormActionState>;
  placeholder?: string;
  required?: boolean;
  suffix?: ReactNode;
  type?: 'number' | 'text';
  value: string | number | null;
};

export function InlineEditInput({
  className,
  disabled = false,
  invalidMessage = ptBR.settings.inlineEdit.invalidValue,
  label,
  max,
  min,
  name,
  onSave,
  placeholder,
  required = true,
  suffix,
  type = 'text',
  value,
}: InlineEditInputProps) {
  const initialValue = value === null ? '' : String(value);
  const id = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const savingRef = useRef(false);
  const [savedValue, setSavedValue] = useState(initialValue);
  const [draft, setDraft] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setSavedValue(initialValue);
    setDraft(initialValue);
    setError(null);
  }, [initialValue]);

  function save(currentValue: string) {
    const nextValue = currentValue.trim();
    if (disabled || pending || savingRef.current || nextValue === savedValue) {
      return;
    }

    const input = inputRef.current;
    if (input && !input.validity.valid) {
      setError(invalidMessage);
      notify.error(invalidMessage);
      return;
    }

    setError(null);
    savingRef.current = true;
    startTransition(async () => {
      try {
        const result = await onSave(nextValue);
        const fieldError = Object.values(result?.fieldErrors ?? {})
          .flat()
          .find(Boolean);
        const actionError = result?.error ?? fieldError;
        if (actionError) {
          setError(actionError);
          notify.error(actionError);
          return;
        }

        setSavedValue(nextValue);
        setDraft(nextValue);
        notify.success(ptBR.settings.inlineEdit.saved);
      } catch {
        setError(ptBR.settings.inlineEdit.saveError);
        notify.error(ptBR.settings.inlineEdit.saveError);
      } finally {
        savingRef.current = false;
      }
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(savedValue);
      setError(null);
    }
  }

  return (
    <div className={className}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Input
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        disabled={disabled || pending}
        id={id}
        max={max}
        min={min}
        name={name}
        onBlur={(event) => save(event.currentTarget.value)}
        onChange={(event) => {
          setDraft(event.currentTarget.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        ref={inputRef}
        required={required}
        suffix={suffix}
        suffixAction={
          pending ? (
            <LoaderCircle
              aria-label={ptBR.settings.inlineEdit.saving}
              className="size-4 animate-spin text-texto2"
              role="status"
              size={16}
            />
          ) : undefined
        }
        type={type}
        value={draft}
      />
      {error ? (
        <p className="mt-1 text-meta text-alerta" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
