'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Toggle } from '@/components/ui/toggle';
import { ptBR } from '@/lib/i18n/pt-BR';
import { contactFiltersToListFilters } from '@/lib/lists/filters';
import { parseContactFilters } from '@/lib/contacts/filters';
import { createSavedListAction } from '@/app/(app)/contatos/listas/actions';

type NewSavedListDialogProps = {
  canShare: boolean;
  currentUserId: string;
};

export function NewSavedListDialog({
  canShare,
  currentUserId,
}: NewSavedListDialogProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const labels = ptBR.contacts.savedListDialog;

  const filters =
    pathname === '/contatos'
      ? contactFiltersToListFilters(
          parseContactFilters(new URLSearchParams(searchParams.toString())),
          currentUserId,
        )
      : {};

  function resetForm() {
    setName('');
    setShared(false);
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    startTransition(async () => {
      const result = await createSavedListAction({ name, shared, filters });
      if ('error' in result) {
        setError(result.error);
        return;
      }
      router.push(`/contatos/listas/${result.id}`);
      router.refresh();
      resetForm();
      setOpen(false);
    });
  }

  return (
    <Dialog
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) resetForm();
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button
          className="h-auto w-full justify-start px-3 py-2 text-[13px]"
          size="sm"
          variant="ghost"
        >
          {labels.trigger}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.description}</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit}>
          <label className="block space-y-2 text-[13px] font-medium text-marinho">
            <span>{labels.name}</span>
            <Input
              autoFocus
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              placeholder={labels.namePlaceholder}
              required
              value={name}
            />
          </label>
          {canShare ? (
            <label className="flex items-center gap-3 text-[13px] font-medium text-marinho">
              <Toggle
                checked={shared}
                onCheckedChange={setShared}
                aria-label={labels.share}
              />
              <span>{labels.share}</span>
            </label>
          ) : null}
          {error ? (
            <p className="text-[13px] text-alerta" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              onClick={() => setOpen(false)}
              type="button"
              variant="secondary"
            >
              {labels.cancel}
            </Button>
            <Button disabled={pending} type="submit">
              {pending ? labels.creating : labels.create}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
