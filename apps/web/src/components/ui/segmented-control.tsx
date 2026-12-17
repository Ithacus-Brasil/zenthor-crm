'use client';

import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

type BaseSegmentOption<Value extends string> = {
  value: Value;
  label: string;
};

type RadioSegmentOption<Value extends string> = BaseSegmentOption<Value> & {
  disabled?: boolean;
  href?: never;
};

type LinkSegmentOption<Value extends string> = BaseSegmentOption<Value> & {
  href: string;
};

type SegmentedControlBaseProps<Value extends string> = {
  'aria-label': string;
  className?: string;
  value: Value;
};

type RadioSegmentedControlProps<Value extends string> =
  SegmentedControlBaseProps<Value> & {
    onValueChange: (value: Value) => void;
    options: readonly RadioSegmentOption<Value>[];
  };

type LinkSegmentedControlProps<Value extends string> =
  SegmentedControlBaseProps<Value> & {
    onValueChange?: never;
    options: readonly LinkSegmentOption<Value>[];
  };

type SegmentedControlProps<Value extends string> =
  RadioSegmentedControlProps<Value> | LinkSegmentedControlProps<Value>;

function hasLinkOptions<Value extends string>(
  props: SegmentedControlProps<Value>,
): props is LinkSegmentedControlProps<Value> {
  const firstOption = props.options[0];
  return firstOption !== undefined && 'href' in firstOption;
}

function SegmentedControl<Value extends string>(
  props: SegmentedControlProps<Value>,
) {
  const { 'aria-label': ariaLabel, className, value } = props;
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const trackClassName = cn(
    'inline-flex h-9 items-center gap-1 rounded-control bg-faixa p-1',
    className,
  );
  const optionClassName =
    'inline-flex h-7 items-center justify-center whitespace-nowrap rounded-control px-3 text-body text-texto2 transition-button hover:text-marinho focus-visible:outline-none focus-visible:shadow-focus';

  if (hasLinkOptions(props)) {
    return (
      <nav
        aria-label={ariaLabel}
        className={trackClassName}
        data-slot="segmented-control"
      >
        {props.options.map((option) => {
          const selected = option.value === value;

          return (
            <Link
              aria-current={selected ? 'page' : undefined}
              className={cn(
                optionClassName,
                selected && 'bg-branco font-semibold text-marinho shadow-sm',
              )}
              data-slot="segmented-control-option"
              href={option.href}
              key={option.value}
            >
              {option.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  const { onValueChange, options } = props;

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
      className={trackClassName}
      data-slot="segmented-control"
      role="radiogroup"
    >
      {options.map((option, index) => {
        const selected = option.value === value;

        return (
          <button
            aria-checked={selected}
            className={cn(
              optionClassName,
              'disabled:cursor-not-allowed disabled:opacity-50',
              selected && 'bg-branco font-semibold text-marinho shadow-sm',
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
