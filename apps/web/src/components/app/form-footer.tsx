'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { UnsavedChangesDialog } from '@/components/app/unsaved-changes-guard';

type FormFooterProps = {
  cancelHref: string;
  className?: string;
  dirty?: boolean;
  form?: string;
  onCancel?: () => void;
  pending: boolean;
  pinned?: boolean;
  submitLabel: string;
  visible?: boolean;
};

export function FormFooter({
  cancelHref,
  className,
  dirty = false,
  form,
  onCancel,
  pending,
  pinned = false,
  submitLabel,
  visible = true,
}: FormFooterProps) {
  const [discardOpen, setDiscardOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;

    document.body.dataset.formFooter = 'true';
    return () => {
      delete document.body.dataset.formFooter;
    };
  }, [visible]);

  function handleCancel() {
    if (!onCancel) return;
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onCancel();
  }

  function discardChanges() {
    setDiscardOpen(false);
    onCancel?.();
  }

  if (!visible) return null;

  return (
    <div
      className={cn(
        pinned
          ? 'z-10 -mx-4 -mb-8 flex h-16 shrink-0 items-center border-t border-fio bg-branco px-4 sm:-mx-8 sm:-mb-10 sm:px-8'
          : 'sticky -bottom-8 z-10 -mx-4 -mb-8 flex h-16 items-center border-t border-fio bg-branco px-4 sm:-bottom-10 sm:-mx-8 sm:-mb-10 sm:px-8',
        className,
      )}
      data-slot="form-footer"
    >
      <div className="flex w-full max-w-240 justify-end gap-2">
        {onCancel ? (
          <Button onClick={handleCancel} type="button" variant="secondary">
            Cancelar
          </Button>
        ) : (
          <Button asChild variant="secondary">
            <Link href={cancelHref}>Cancelar</Link>
          </Button>
        )}
        <Button form={form} loading={pending} type="submit">
          {submitLabel}
        </Button>
      </div>
      {onCancel ? (
        <UnsavedChangesDialog
          onCancel={() => setDiscardOpen(false)}
          onDiscard={discardChanges}
          open={discardOpen}
        />
      ) : null}
    </div>
  );
}
