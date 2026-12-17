'use client';

import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

type SegmentOption<Value extends string> = {
  value: Value;
  label: string;
  disabled?: boolean;
};

type SegmentedControlProps<Value extends string> = {
  'aria-label': string;
  className?: string;
  onValueChange: (value: Value) => void;
  options: readonly SegmentOption<Value>[];
  value: Value;
};

function SegmentedControl<Value extends string>({
  'aria-label': ariaLabel,
  className,
  onValueChange,
  options,
  value,
}: SegmentedControlProps<Value>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const enabledIndices = options.flatMap((option, optionIndex) =>
      option.disabled ? [] : [optionIndex],
    );
    if (enabledIndices.length === 0) return;

    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : null;
    const currentIndex = enabledIndices.indexOf(index);
    const nextIndex =
      event.key === 'Home'
        ? enabledIndices[0]
        : event.key === 'End'
          ? enabledIndices[enabledIndices.length - 1]
          : direction !== null && currentIndex >= 0
            ? enabledIndices[
                (currentIndex + direction + enabledIndices.length) %
                  enabledIndices.length
              ]
            : undefined;

    if (nextIndex === undefined) return;
    const nextOption = options[nextIndex];
    if (nextOption === undefined) return;

    event.preventDefault();
    onValueChange(nextOption.value);
    buttonRefs.current[nextIndex]?.focus();
  }

  const hasSelectedOption = options.some((option) => option.value === value);
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);

  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-8 items-center rounded-control border border-fio bg-branco p-0.5',
        className,
      )}
      data-slot="segmented-control"
      role="radiogroup"
    >
      {options.map((option, index) => {
        const selected = option.value === value;

        return (
          <button
            aria-checked={selected}
            className={cn(
              'h-full rounded-control px-3 text-label text-marinho transition-button hover:bg-linha-hover focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50',
              selected && 'bg-marinho text-branco hover:bg-marinho-hover',
            )}
            data-slot="segmented-control-option"
            disabled={option.disabled}
            key={option.value}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={(element) => {
              buttonRefs.current[index] = element;
            }}
            role="radio"
            tabIndex={
              selected || (!hasSelectedOption && index === firstEnabledIndex)
                ? 0
                : -1
            }
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export { SegmentedControl };
