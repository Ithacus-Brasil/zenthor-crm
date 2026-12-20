'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Circle } from 'lucide-react';
import { setAiEnabledAction } from '@/app/(app)/ia/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Toggle } from '@/components/ui/toggle';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type AiPageHeaderProps = {
  title: string;
  description: string;
  enabled: boolean;
  dirty?: boolean;
  saving?: boolean;
  onSave?: () => void;
};

export function AiPageHeader({
  title,
  description,
  enabled,
  dirty = false,
  saving = false,
  onSave,
}: AiPageHeaderProps) {
  const router = useRouter();
  const [currentEnabled, setCurrentEnabled] = useState(enabled);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setCurrentEnabled(enabled);
  }, [enabled]);

  function saveEnabled(nextEnabled: boolean) {
    startTransition(() => {
      void setAiEnabledAction(nextEnabled)
        .then((result) => {
          if ('error' in result) {
            notify.error(result.error);
            return;
          }
          setCurrentEnabled(nextEnabled);
          setConfirmOpen(false);
          notify.success(ptBR.aiSettings.common.saveSuccess);
          router.refresh();
        })
        .catch(() => notify.error(ptBR.aiSettings.common.enableError));
    });
  }

  function onEnabledChange(nextEnabled: boolean) {
    if (nextEnabled === currentEnabled) return;
    if (nextEnabled) {
      setConfirmOpen(true);
      return;
    }
    saveEnabled(false);
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-page-title">{title}</h1>
          <p className="mt-1 text-size-label text-texto2">{description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
          <div className="flex items-center gap-2 rounded-control border border-fio bg-branco px-3 py-2">
            <Circle
              aria-hidden="true"
              className={
                currentEnabled
                  ? 'fill-verde stroke-verde'
                  : 'fill-texto2 stroke-texto2'
              }
              size={8}
            />
            <span className="whitespace-nowrap text-size-label font-medium text-marinho">
              {currentEnabled
                ? ptBR.aiSettings.common.enabled
                : ptBR.aiSettings.common.disabled}
            </span>
            <Toggle
              aria-label={
                currentEnabled
                  ? ptBR.aiSettings.common.enabled
                  : ptBR.aiSettings.common.disabled
              }
              checked={currentEnabled}
              disabled={pending}
              onCheckedChange={onEnabledChange}
            />
          </div>
          {onSave ? (
            <Button
              disabled={!dirty || saving || pending}
              onClick={onSave}
              type="button"
            >
              {saving
                ? ptBR.aiSettings.common.saving
                : ptBR.aiSettings.common.save}
            </Button>
          ) : null}
        </div>
      </header>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ptBR.aiSettings.common.enableTitle}</DialogTitle>
            <DialogDescription>
              {ptBR.aiSettings.common.enableDescription}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() => setConfirmOpen(false)}
              type="button"
              variant="secondary"
            >
              {ptBR.aiSettings.common.cancel}
            </Button>
            <Button
              disabled={pending}
              onClick={() => saveEnabled(true)}
              type="button"
            >
              {pending
                ? ptBR.aiSettings.common.saving
                : ptBR.aiSettings.common.enableConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AiPageFooter({ text }: { text: string }) {
  return <p className="text-size-caption text-texto2">{text}</p>;
}
