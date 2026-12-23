'use client';

import { useEffect, useRef, useState } from 'react';
import { Folder, Paperclip, Plus, Zap, type LucideIcon } from 'lucide-react';
import { ptBR } from '@/lib/i18n/pt-BR';
import { cn } from '@/lib/utils';

type ComposerAction = {
  disabled?: boolean;
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
};

type ComposerActionsMenuProps = {
  attachDisabled: boolean;
  disabled: boolean;
  onAttach: () => void;
  onQuickReplies: () => void;
  onSavedFiles: () => void;
};

/**
 * The round "+" on the left of the composer, like WhatsApp: it keeps the
 * input clear and opens the file, saved-files and quick-reply actions.
 */
export function ComposerActionsMenu({
  attachDisabled,
  disabled,
  onAttach,
  onQuickReplies,
  onSavedFiles,
}: ComposerActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const actions: ComposerAction[] = [
    {
      disabled: attachDisabled,
      icon: Paperclip,
      label: ptBR.conversations.message.attachFromDevice,
      onSelect: onAttach,
    },
    {
      icon: Folder,
      label: ptBR.conversations.gallery.open,
      onSelect: onSavedFiles,
    },
    {
      icon: Zap,
      label: ptBR.conversations.quickReplies.open,
      onSelect: onQuickReplies,
    },
  ];

  return (
    <div
      className="relative flex h-10 shrink-0 items-center pointer-coarse:h-11"
      ref={rootRef}
    >
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ptBR.conversations.message.moreActions}
        className={cn(
          'inline-flex size-9 items-center justify-center rounded-full text-marinho transition-colors hover:bg-fundo focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-texto2/40 disabled:hover:bg-transparent',
          open && 'bg-faixa hover:bg-faixa',
        )}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        type="button"
      >
        <Plus
          aria-hidden="true"
          className={cn(
            'transition-transform motion-reduce:transition-none',
            open && 'rotate-45',
          )}
          size={24}
        />
      </button>

      {open ? (
        <div
          aria-label={ptBR.conversations.message.moreActions}
          className="absolute bottom-full left-0 z-40 mb-3 w-60 rounded-card border border-fio bg-branco p-1.5 shadow-floating motion-safe:animate-voice-lock-in"
          role="menu"
        >
          {actions.map(
            ({ disabled: itemDisabled, icon: Icon, label, onSelect }) => (
              <button
                className="flex w-full items-center gap-3 rounded-control px-2.5 py-2 text-left text-size-label font-medium text-marinho transition-colors hover:bg-fundo focus-visible:bg-fundo focus-visible:outline-none disabled:cursor-not-allowed disabled:text-texto2"
                disabled={itemDisabled}
                key={label}
                onClick={() => {
                  setOpen(false);
                  onSelect();
                }}
                role="menuitem"
                type="button"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-faixa text-marinho"
                >
                  <Icon size={18} />
                </span>
                {label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
