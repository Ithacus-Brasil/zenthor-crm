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

type AnonymizeContactDialogProps = {
  contactId: string;
};

export function AnonymizeContactDialog({
  contactId,
}: AnonymizeContactDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canConfirm =
    confirmation.trim().toUpperCase() === 'ANONIMIZAR' && !pending;

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setConfirmation('');
      setError(null);
    }
  }

  async function confirmAnonymization() {
    if (!canConfirm) return;
    setPending(true);
    setError(null);
    try {
      const result = await anonymizeContactAction(contactId, confirmation);
      if (!result?.ok) {
        setError(result?.error ?? ptBR.contacts.anonymize.error);
        return;
      }
      handleOpenChange(false);
      router.refresh();
    } catch {
      setError(ptBR.contacts.anonymize.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        className="text-alerta hover:bg-alerta/8"
        onClick={() => setOpen(true)}
        type="button"
        variant="ghost"
      >
        {ptBR.contacts.anonymize.button}
      </Button>
      <Dialog onOpenChange={handleOpenChange} open={open}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ptBR.contacts.anonymize.title}</DialogTitle>
            <DialogDescription>
              {ptBR.contacts.anonymize.removed}
            </DialogDescription>
          </DialogHeader>
          <p className="text-[13px] text-texto2">
            {ptBR.contacts.anonymize.retained}
          </p>
          <p className="text-[13px] font-semibold text-alerta">
            {ptBR.contacts.anonymize.irreversible}
          </p>
          <label
            className="text-[13px] font-medium text-marinho"
            htmlFor="anonymize-confirmation"
          >
            {ptBR.contacts.anonymize.confirmationLabel}
          </label>
          <Input
            id="anonymize-confirmation"
            autoComplete="off"
            onChange={(event) => {
              setConfirmation(event.target.value);
              setError(null);
            }}
            value={confirmation}
          />
          {error ? (
            <p className="text-[13px] text-alerta" role="alert">
              {error}
            </p>
          ) : null}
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
