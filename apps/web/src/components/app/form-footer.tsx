'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type FormFooterProps = {
  cancelHref: string;
  className?: string;
  form?: string;
  pending: boolean;
  submitLabel: string;
  visible?: boolean;
};

export function FormFooter({
  cancelHref,
  className,
  form,
  pending,
  submitLabel,
  visible = true,
}: FormFooterProps) {
  useEffect(() => {
    if (!visible) return;

    document.body.dataset.formFooter = 'true';
    return () => {
      delete document.body.dataset.formFooter;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={cn(
        'sticky -bottom-10 z-10 -mx-8 -mb-10 flex h-16 items-center border-t border-fio bg-branco px-8',
        className,
      )}
      data-slot="form-footer"
    >
      <div className="flex w-full max-w-240 justify-end gap-2">
        <Button asChild variant="secondary">
          <Link href={cancelHref}>Cancelar</Link>
        </Button>
        <Button form={form} loading={pending} type="submit">
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
