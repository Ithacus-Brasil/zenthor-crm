'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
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
import {
  deleteSavedListAction,
  renameSavedListAction,
  setSavedListSharedAction,
} from '@/app/(app)/contatos/listas/actions';

type SavedListActionsMenuProps = {
  canShare: boolean;
  listId: string;
  name: string;
  shared: boolean;
};

type DialogKind = 'rename' | 'delete' | null;

export function SavedListActionsMenu({
  canShare,
  listId,
  name,
  shared,
}: SavedListActionsMenuProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [nextName, setNextName] = useState(name);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const labels = ptBR.contacts.savedListPage;

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    startTransition(async () => {
      const result = await renameSavedListAction(listId, nextName);
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setDialog(null);
      router.refresh();
    });
  }

  function toggleSharing() {
    setError('');
    startTransition(async () => {
      const result = await setSavedListSharedAction(listId, !shared);
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setMenuOpen(false);
      router.refresh();
    });
  }

  function removeList() {
    setError('');
    startTransition(async () => {
      const result = await deleteSavedListAction(listId);
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setDialog(null);
      router.push('/contatos');
      router.refresh();
    });
  }

  return (
    <div className="relative">
      <Button
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        aria-label={labels.actions(name)}
        className="size-10 p-0"
        onClick={() => setMenuOpen((open) => !open)}
        size="icon"
        variant="ghost"
      >
        <MoreHorizontal aria-hidden="true" size={20} />
      </Button>
      {menuOpen ? (
        <div
          className="absolute right-0 top-full z-30 mt-1 w-56 rounded-card border border-fio bg-branco p-1 shadow-floating"
          role="menu"
        >
          <button
            className="w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo"
            onClick={() => {
              setNextName(name);
              setError('');
              setDialog('rename');
              setMenuOpen(false);
            }}
            role="menuitem"
            type="button"
          >
            {labels.rename}
          </button>
          {canShare || shared ? (
            <button
              className="w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-marinho hover:bg-fundo disabled:opacity-50"
              disabled={pending}
              onClick={toggleSharing}
              role="menuitem"
              type="button"
            >
              {shared ? labels.stopSharing : labels.share}
            </button>
          ) : null}
          <button
            className="w-full rounded-control px-3 py-2 text-left text-[13px] font-medium text-alerta hover:bg-alerta/8"
            onClick={() => {
              setError('');
              setDialog('delete');
              setMenuOpen(false);
            }}
            role="menuitem"
            type="button"
          >
            {labels.delete}
          </button>
        </div>
      ) : null}
      {error && !dialog ? (
        <p
          className="absolute right-0 top-full mt-1 w-64 rounded-control bg-branco p-2 text-[12px] text-alerta shadow-floating"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <Dialog
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        open={dialog !== null}
      >
        <DialogContent>
          {dialog === 'rename' ? (
            <>
              <DialogHeader>
                <DialogTitle>{labels.renameTitle}</DialogTitle>
                <DialogDescription>
                  {labels.renameDescription}
                </DialogDescription>
              </DialogHeader>
              <form className="space-y-4" onSubmit={rename}>
                <Input
                  aria-label={ptBR.contacts.savedListDialog.name}
                  autoFocus
                  maxLength={80}
                  onChange={(event) => setNextName(event.target.value)}
                  required
                  value={nextName}
                />
                {error ? (
                  <p className="text-[13px] text-alerta" role="alert">
                    {error}
                  </p>
                ) : null}
                <DialogFooter>
                  <Button
                    onClick={() => setDialog(null)}
                    type="button"
                    variant="secondary"
                  >
                    {labels.cancel}
                  </Button>
                  <Button disabled={pending} type="submit">
                    {labels.save}
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{labels.confirmDelete}</DialogTitle>
                <DialogDescription>
                  {labels.deleteConfirm(name)} {labels.deleteDescription}
                </DialogDescription>
              </DialogHeader>
              {error ? (
                <p className="text-[13px] text-alerta" role="alert">
                  {error}
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  onClick={() => setDialog(null)}
                  type="button"
                  variant="secondary"
                >
                  {labels.cancel}
                </Button>
                <Button
                  disabled={pending}
                  onClick={removeList}
                  type="button"
                  variant="destructive"
                >
                  {labels.delete}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
