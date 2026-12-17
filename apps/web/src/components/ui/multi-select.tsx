'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type MultiSelectOption = {
  value: string;
  label: string;
};

type MultiSelectProps = {
  'aria-label': string;
  emptyLabel: string;
  onValueChange: (value: string[]) => void;
  options: readonly MultiSelectOption[];
  value: readonly string[];
};

export function MultiSelect({
  'aria-label': ariaLabel,
  emptyLabel,
  onValueChange,
  options,
  value,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedOptions = options.filter((option) =>
    value.includes(option.value),
  );
  const selectedLabel =
    selectedOptions.map((option) => option.label).join(', ') || emptyLabel;

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function toggleOption(optionValue: string) {
    onValueChange(
      value.includes(optionValue)
        ? value.filter((item) => item !== optionValue)
        : [...value, optionValue],
    );
  }

  return (
    <div className="relative w-full" ref={rootRef}>
      <Button
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`${ariaLabel}: ${selectedLabel}`}
        className="w-full justify-between"
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        type="button"
        variant="secondary"
      >
        <span className="min-w-0 truncate text-left">{selectedLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className="shrink-0 text-texto2"
          size={16}
          strokeWidth={2}
        />
      </Button>
      {open ? (
        <div
          aria-label={ariaLabel}
          aria-multiselectable="true"
          className="absolute left-0 top-full z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-control border border-fio bg-branco p-1 shadow-floating"
          role="listbox"
        >
          {options.map((option) => {
            const selected = value.includes(option.value);

            return (
              <button
                aria-selected={selected}
                className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-body text-marinho hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus"
                key={option.value}
                onClick={() => toggleOption(option.value)}
                role="option"
                type="button"
              >
                <span
                  className={cn(
                    'flex size-4 shrink-0 items-center justify-center rounded-sm border border-fio',
                    selected && 'border-marinho bg-marinho text-branco',
                  )}
                >
                  {selected ? (
                    <Check aria-hidden="true" size={12} strokeWidth={2.5} />
                  ) : null}
                </span>
                <span className="min-w-0 truncate">{option.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
