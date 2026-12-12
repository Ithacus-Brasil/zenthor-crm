'use client';

import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

type SegmentOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SegmentedControlProps = {
  ariaLabel: string;
  className?: string;
  onValueChange: (value: string) => void;
  options: SegmentOption[];
  value: string;
};

function SegmentedControl({
  ariaLabel,
  className,
  onValueChange,
  options,
  value,
}: SegmentedControlProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;

    if (direction === 0) return;

    const enabledIndices = options.flatMap((option, optionIndex) =>
      option.disabled ? [] : [optionIndex],
    );
    const currentIndex = enabledIndices.indexOf(index);

    if (currentIndex < 0 || enabledIndices.length === 0) return;

    event.preventDefault();
    const nextIndex =
      enabledIndices[
        (currentIndex + direction + enabledIndices.length) %
          enabledIndices.length
      ];
    if (nextIndex === undefined) return;
    const nextOption = options[nextIndex];
    if (nextOption === undefined) return;

    onValueChange(nextOption.value);
    buttonRefs.current[nextIndex]?.focus();
  }

  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-1 rounded-control bg-faixa p-1',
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
              'rounded-control px-3 py-2 text-[13px] text-texto2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marinho disabled:cursor-not-allowed disabled:opacity-50',
              selected && 'bg-branco font-semibold text-marinho',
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
            tabIndex={selected ? 0 : -1}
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
