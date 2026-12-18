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
import { notify } from '@/lib/notify';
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
  const [pending, startTransition] = useTransition();
  const labels = ptBR.contacts.savedListPage;

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      try {
        const result = await renameSavedListAction(listId, nextName);
        if ('error' in result) {
          notify.error(result.error);
          return;
        }
        notify.success(labels.renamed);
        setDialog(null);
        router.refresh();
      } catch {
        notify.error(labels.renameError);
      }
    });
  }

  function toggleSharing() {
    startTransition(async () => {
      try {
        const result = await setSavedListSharedAction(listId, !shared);
        if ('error' in result) {
          notify.error(result.error);
          return;
        }
        notify.success(labels.sharingUpdated);
        setMenuOpen(false);
        router.refresh();
      } catch {
        notify.error(labels.shareError);
      }
    });
  }

  function removeList() {
    startTransition(async () => {
      try {
        const result = await deleteSavedListAction(listId);
        if ('error' in result) {
          notify.error(result.error);
          return;
        }
        notify.success(labels.deleted);
        setDialog(null);
        router.push('/contatos');
        router.refresh();
      } catch {
        notify.error(labels.deleteError);
      }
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
        iconOnly={MoreHorizontal}
        variant="ghost"
      />
      {menuOpen ? (
        <div
          className="absolute right-0 top-full z-30 mt-1 w-56 rounded-card border border-fio bg-branco p-1 shadow-floating"
          role="menu"
        >
          <button
            className="w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-marinho hover:bg-fundo"
            onClick={() => {
              setNextName(name);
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
              className="w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-marinho hover:bg-fundo disabled:opacity-50"
              disabled={pending}
              onClick={toggleSharing}
              role="menuitem"
              type="button"
            >
              {shared ? labels.stopSharing : labels.share}
            </button>
          ) : null}
          <button
            className="w-full rounded-control px-3 py-2 text-left text-size-label font-medium text-alerta hover:bg-alerta/8"
            onClick={() => {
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
                  variant="destructive-solid"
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
