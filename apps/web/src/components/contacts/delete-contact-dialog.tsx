'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteContactAction } from '@/app/(app)/contatos/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type DeleteContactDialogProps = {
  contactId: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function DeleteContactDialog({
  contactId,
  open: controlledOpen,
  onOpenChange,
}: DeleteContactDialogProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const canConfirm = confirmation.trim().toUpperCase() === 'APAGAR' && !pending;

  function handleOpenChange(nextOpen: boolean) {
    if (!isControlled) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (!nextOpen) {
      setConfirmation('');
    }
  }

  async function confirmDeletion() {
    if (!canConfirm) return;
    setPending(true);
    try {
      const result = await deleteContactAction(contactId, confirmation);
      if (!result?.ok) {
        notify.error(result?.error ?? ptBR.contacts.delete.error);
        return;
      }
      notify.success(ptBR.contacts.delete.success);
      handleOpenChange(false);
      router.push('/contatos');
      router.refresh();
    } catch {
      notify.error(ptBR.contacts.delete.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {isControlled ? null : (
        <Button
          className="text-alerta hover:bg-alerta/8"
          onClick={() => handleOpenChange(true)}
          type="button"
          variant="ghost"
        >
          {ptBR.contacts.delete.button}
        </Button>
      )}
      <Dialog onOpenChange={handleOpenChange} open={open}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ptBR.contacts.delete.title}</DialogTitle>
            <DialogDescription>
              {ptBR.contacts.delete.description}
            </DialogDescription>
          </DialogHeader>
          <label
            className="text-size-label font-medium text-marinho"
            htmlFor="delete-confirmation"
          >
            {ptBR.contacts.delete.confirmationLabel}
          </label>
          <Input
            id="delete-confirmation"
            autoComplete="off"
            onChange={(event) => {
              setConfirmation(event.target.value);
            }}
            value={confirmation}
          />
          <DialogFooter>
            <Button
              onClick={() => handleOpenChange(false)}
              type="button"
              variant="secondary"
            >
              {ptBR.contacts.delete.cancel}
            </Button>
            <Button
              disabled={!canConfirm}
              onClick={() => void confirmDeletion()}
              type="button"
              variant="destructive-solid"
            >
              {pending
                ? ptBR.contacts.delete.pending
                : ptBR.contacts.delete.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
