'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import type {
  ComponentProps,
  FocusEvent,
  KeyboardEvent,
  RefObject,
  ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type DropdownMenuProps = {
  children: ReactNode;
  label: string;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  trigger: ReactNode;
};

const DropdownMenuCloseContext = createContext<() => void>(() => undefined);

function DropdownMenu({
  children,
  label,
  trigger,
  triggerRef: externalTriggerRef,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const localTriggerRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = externalTriggerRef ?? localTriggerRef;
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', closeOutside);
    contentRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();

    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function onRootBlur(event: FocusEvent<HTMLDivElement>) {
    const nextTarget = event.relatedTarget;

    if (
      nextTarget === null ||
      !(nextTarget instanceof Node) ||
      (!rootRef.current?.contains(nextTarget) &&
        !triggerRef.current?.contains(nextTarget))
    ) {
      setOpen(false);
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      contentRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    let nextIndex: number | undefined;

    if (event.key === 'ArrowDown') {
      nextIndex = (index + 1 + items.length) % items.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    }

    const nextItem = nextIndex === undefined ? undefined : items[nextIndex];
    if (nextItem) {
      event.preventDefault();
      nextItem.focus();
    }
  }

  return (
    <div className="relative inline-flex" onBlur={onRootBlur} ref={rootRef}>
      <Button
        aria-controls={menuId}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        className="size-8 p-0"
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        size="sm"
        type="button"
        variant="ghost"
      >
        {trigger}
      </Button>
      {open ? (
        <DropdownMenuCloseContext.Provider value={() => setOpen(false)}>
          <div
            aria-label={label}
            className="absolute right-0 top-full z-30 mt-1 min-w-48 rounded-card border border-fio bg-branco p-1 shadow-floating"
            id={menuId}
            onKeyDown={onMenuKeyDown}
            ref={contentRef}
            role="menu"
          >
            {children}
          </div>
        </DropdownMenuCloseContext.Provider>
      ) : null}
    </div>
  );
}

type DropdownMenuItemProps = ComponentProps<'button'> & {
  destructive?: boolean;
};

function DropdownMenuItem({
  className,
  destructive = false,
  onClick,
  ...props
}: DropdownMenuItemProps) {
  const closeMenu = useContext(DropdownMenuCloseContext);

  return (
    <button
      className={cn(
        'w-full rounded-control px-3 py-2 text-left text-meta font-medium hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50',
        destructive ? 'text-alerta hover:bg-alerta/8' : 'text-marinho',
        className,
      )}
      onClick={(event) => {
        onClick?.(event);
        closeMenu();
      }}
      role="menuitem"
      tabIndex={0}
      type="button"
      {...props}
    />
  );
}

export { DropdownMenu, DropdownMenuItem };
