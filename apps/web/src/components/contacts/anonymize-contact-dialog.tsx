'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { anonymizeContactAction } from '@/app/(app)/contatos/actions';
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

type AnonymizeContactDialogProps = {
  contactId: string;
  /**
   * When provided, the dialog is controlled by the caller (for example from a
   * "Mais ações" menu) and the built-in trigger button is not rendered.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function AnonymizeContactDialog({
  contactId,
  open: controlledOpen,
  onOpenChange,
}: AnonymizeContactDialogProps) {
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const canConfirm =
    confirmation.trim().toUpperCase() === 'ANONIMIZAR' && !pending;

  function handleOpenChange(nextOpen: boolean) {
    if (!isControlled) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (!nextOpen) {
      setConfirmation('');
    }
  }

  async function confirmAnonymization() {
    if (!canConfirm) return;
    setPending(true);
    try {
      const result = await anonymizeContactAction(contactId, confirmation);
      if (!result?.ok) {
        notify.error(result?.error ?? ptBR.contacts.anonymize.error);
        return;
      }
      notify.success(ptBR.contacts.anonymize.success);
      handleOpenChange(false);
      router.refresh();
    } catch {
      notify.error(ptBR.contacts.anonymize.error);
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
          {ptBR.contacts.anonymize.button}
        </Button>
      )}
      <Dialog onOpenChange={handleOpenChange} open={open}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ptBR.contacts.anonymize.title}</DialogTitle>
            <DialogDescription>
              {ptBR.contacts.anonymize.removed}
            </DialogDescription>
          </DialogHeader>
          <p className="text-size-label text-texto2">
            {ptBR.contacts.anonymize.retained}
          </p>
          <p className="text-size-label font-semibold text-alerta">
            {ptBR.contacts.anonymize.irreversible}
          </p>
          <label
            className="text-size-label font-medium text-marinho"
            htmlFor="anonymize-confirmation"
          >
            {ptBR.contacts.anonymize.confirmationLabel}
          </label>
          <Input
            id="anonymize-confirmation"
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
              {ptBR.contacts.anonymize.cancel}
            </Button>
            <Button
              disabled={!canConfirm}
              onClick={() => void confirmAnonymization()}
              type="button"
              variant="destructive-solid"
            >
              {pending
                ? ptBR.contacts.anonymize.pending
                : ptBR.contacts.anonymize.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
