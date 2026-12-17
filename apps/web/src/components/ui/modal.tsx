'use client';

import { Info, X } from 'lucide-react';
import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter as DialogFooterBase,
  DialogHeader as DialogHeaderBase,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type ModalHeaderProps = {
  subtitle?: string;
  title: string;
};

function ModalHeader({ subtitle, title }: ModalHeaderProps) {
  return (
    <DialogHeaderBase className="relative pr-10">
      <DialogTitle>{title}</DialogTitle>
      {subtitle ? <DialogDescription>{subtitle}</DialogDescription> : null}
      <DialogClose asChild>
        <Button
          aria-label="Fechar"
          className="absolute right-0 top-0 size-8"
          iconOnly={X}
          type="button"
          variant="ghost"
        />
      </DialogClose>
    </DialogHeaderBase>
  );
}

type ModalFooterProps = {
  cancelDisabled?: boolean;
  cancelLabel?: string;
  confirmDisabled?: boolean;
  confirmForm?: string;
  confirmLabel?: string;
  confirmVariant?: 'destructive-solid' | 'primary';
  confirmType?: 'button' | 'reset' | 'submit';
  onConfirm?: () => void;
};

function ModalFooter({
  cancelDisabled = false,
  cancelLabel = 'Cancelar',
  confirmDisabled = false,
  confirmForm,
  confirmLabel = 'Salvar',
  confirmVariant = 'primary',
  confirmType = 'button',
  onConfirm,
}: ModalFooterProps) {
  return (
    <DialogFooterBase>
      <DialogClose asChild>
        <Button disabled={cancelDisabled} type="button" variant="secondary">
          {cancelLabel}
        </Button>
      </DialogClose>
      <Button
        disabled={confirmDisabled}
        form={confirmForm}
        onClick={onConfirm}
        type={confirmType}
        variant={confirmVariant}
      >
        {confirmLabel}
      </Button>
    </DialogFooterBase>
  );
}

type InfoStripProps = {
  children: ReactNode;
};

function InfoStrip({ children }: InfoStripProps) {
  return (
    <div
      className="flex items-start gap-2 rounded-control bg-faixa p-3 text-size-label text-marinho"
      data-slot="info-strip"
      role="note"
    >
      <Info
        aria-hidden="true"
        className="mt-0.5 shrink-0"
        size={16}
        strokeWidth={2}
      />
      <div>{children}</div>
    </div>
  );
}

type ModalProps = {
  cancelDisabled?: boolean;
  cancelLabel?: string;
  children: ReactNode;
  confirmDisabled?: boolean;
  confirmForm?: string;
  confirmLabel?: string;
  confirmVariant?: 'destructive-solid' | 'primary';
  confirmType?: 'button' | 'reset' | 'submit';
  contentClassName?: string;
  hideFooter?: boolean;
  info?: ReactNode;
  onConfirm?: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  scrollableBody?: boolean;
  subtitle?: string;
  title: string;
};

function Modal({
  cancelDisabled,
  cancelLabel,
  children,
  confirmDisabled,
  confirmForm,
  confirmLabel,
  confirmVariant,
  confirmType,
  contentClassName,
  hideFooter = false,
  info,
  onConfirm,
  onOpenChange,
  open,
  returnFocusRef,
  scrollableBody = false,
  subtitle,
  title,
}: ModalProps) {
  const recordedReturnFocusRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className={cn(
          scrollableBody && 'flex max-h-dialog flex-col overflow-hidden',
          contentClassName,
        )}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const preferredTarget = returnFocusRef?.current;
          const returnFocusTarget = preferredTarget?.isConnected
            ? preferredTarget
            : recordedReturnFocusRef.current;
          recordedReturnFocusRef.current = null;
          if (returnFocusTarget?.isConnected) returnFocusTarget.focus();
        }}
        onOpenAutoFocus={() => {
          const activeElement = document.activeElement;
          recordedReturnFocusRef.current =
            activeElement instanceof HTMLElement ? activeElement : null;
        }}
      >
        <div className={scrollableBody ? 'shrink-0' : undefined}>
          <ModalHeader subtitle={subtitle} title={title} />
        </div>
        {scrollableBody ? (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
            {info ? <InfoStrip>{info}</InfoStrip> : null}
            {children}
          </div>
        ) : (
          <>
            {info ? <InfoStrip>{info}</InfoStrip> : null}
            {children}
          </>
        )}
        {hideFooter ? null : (
          <div className={scrollableBody ? 'shrink-0' : undefined}>
            <ModalFooter
              cancelDisabled={cancelDisabled}
              cancelLabel={cancelLabel}
              confirmDisabled={confirmDisabled}
              confirmForm={confirmForm}
              confirmLabel={confirmLabel}
              confirmVariant={confirmVariant}
              confirmType={confirmType}
              onConfirm={onConfirm}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export { InfoStrip, Modal, ModalFooter, ModalHeader };
