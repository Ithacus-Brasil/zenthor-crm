'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type UnsavedChangesDialogProps = {
  onCancel: () => void;
  onDiscard: () => void;
  open: boolean;
  preview?: boolean;
};

export function UnsavedChangesDialog({
  onCancel,
  onDiscard,
  open,
  preview = false,
}: UnsavedChangesDialogProps) {
  if (preview) {
    if (!open) return null;

    return (
      <section
        aria-describedby="unsaved-changes-preview-description"
        aria-labelledby="unsaved-changes-preview-title"
        aria-modal="false"
        className="w-full max-w-150 rounded-modal border border-fio bg-branco px-6 py-7 shadow-floating"
        role="dialog"
      >
        <div className="flex flex-col gap-1.5">
          <h2
            className="text-xl font-bold text-marinho"
            id="unsaved-changes-preview-title"
          >
            Descartar alterações?
          </h2>
          <p
            className="text-section-subtitle"
            id="unsaved-changes-preview-description"
          >
            As alterações feitas neste formulário serão perdidas.
          </p>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onCancel} type="button" variant="secondary">
            Continuar editando
          </Button>
          <Button onClick={onDiscard} type="button" variant="destructive-solid">
            Descartar
          </Button>
        </div>
      </section>
    );
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
      open={open}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Descartar alterações?</DialogTitle>
          <DialogDescription>
            As alterações feitas neste formulário serão perdidas.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onCancel} type="button" variant="secondary">
            Continuar editando
          </Button>
          <Button onClick={onDiscard} type="button" variant="destructive-solid">
            Descartar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) {
      setPendingHref(null);
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    const onClick = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      if (!(event.target instanceof Element)) return;

      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (
        !anchor ||
        anchor.hasAttribute('target') ||
        anchor.hasAttribute('download')
      ) {
        return;
      }

      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;

      event.preventDefault();
      setPendingHref(
        `${destination.pathname}${destination.search}${destination.hash}`,
      );
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  function cancel() {
    setPendingHref(null);
  }

  function discard() {
    const href = pendingHref;
    setPendingHref(null);
    if (href) router.push(href);
  }

  return (
    <UnsavedChangesDialog
      onCancel={cancel}
      onDiscard={discard}
      open={pendingHref !== null}
    />
  );
}
