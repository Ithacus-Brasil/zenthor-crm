'use client';

import { useEffect, useMemo, useState } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ptBR } from '@/lib/i18n/pt-BR';
import {
  start,
  type AssistedSendPrepared,
  type AssistedSendTemplate,
} from '@/lib/lists/assisted-run';
import { resolveQuickReply } from '@/lib/conversations/quick-replies';
import { prepareAssistedSendAction } from '@/app/(app)/contatos/listas/actions';
import { notify } from '@/lib/notify';

export type AssistedSendTemplateOption = {
  key: string;
  label: string;
  template: AssistedSendTemplate;
};

type AssistedSendDialogProps = {
  contactIds?: string[];
  listCount: number;
  listId: string;
  ownerId: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  storeName: string | null;
  templates: AssistedSendTemplateOption[];
};

export function AssistedSendDialog({
  contactIds,
  listCount,
  listId,
  ownerId,
  onOpenChange,
  open,
  storeName,
  templates,
}: AssistedSendDialogProps) {
  const router = useRouter();
  const [templateKey, setTemplateKey] = useState('automation:M10');
  const [prepared, setPrepared] = useState<AssistedSendPrepared | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const contactIdsKey = contactIds?.join('\u001f') ?? '';
  const selectedContactIds = useMemo(
    () => (contactIdsKey ? contactIdsKey.split('\u001f') : undefined),
    [contactIdsKey],
  );
  const selectedOption = useMemo(
    () =>
      templates.find((option) => option.key === templateKey) ??
      templates[0] ?? {
        key: 'automation:M10',
        label: ptBR.contacts.assistedSend.recoveryTemplate,
        template: { kind: 'automation' as const, code: 'M10' as const },
      },
    [templateKey, templates],
  );

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setPrepared(null);
    setError('');
    setLoading(true);
    void prepareAssistedSendAction({
      listId,
      contactIds: selectedContactIds,
      template: selectedOption.template,
    })
      .then((result) => {
        if (cancelled) return;
        if ('error' in result) {
          notify.error(result.error);
          return;
        }
        setPrepared(result);
      })
      .catch(() => {
        if (!cancelled) notify.error(ptBR.contacts.assistedSend.prepareError);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [listId, open, selectedContactIds, selectedOption]);

  const firstItem = prepared?.items[0];
  const preview = firstItem
    ? resolveQuickReply(prepared!.templateBody, {
        contactName: firstItem.name,
        model: firstItem.model,
        storeName,
        time: null,
      }).text
    : '';

  function beginRun() {
    if (!prepared || prepared.items.length === 0) return;
    const runId = crypto.randomUUID();
    const run = start(
      {
        runId,
        ownerId,
        listId,
        listName: prepared.listName,
        templateBody: prepared.templateBody,
        items: prepared.items,
      },
      window.sessionStorage,
    );
    if (!run) {
      setError(ptBR.contacts.assistedSend.prepareError);
      return;
    }
    onOpenChange(false);
    router.push(`/conversas/${run.items[0]!.conversationId}?envio=${runId}`);
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{ptBR.contacts.assistedSend.title}</DialogTitle>
          <DialogDescription>
            {ptBR.contacts.assistedSend.description}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block space-y-2 text-size-label font-medium text-marinho">
            <span>{ptBR.contacts.assistedSend.template}</span>
            <Select onValueChange={setTemplateKey} value={selectedOption.key}>
              <SelectTrigger aria-label={ptBR.contacts.assistedSend.template}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {templates.map((option) => (
                  <SelectItem key={option.key} value={option.key}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <p className="text-size-label text-texto2">
            {selectedContactIds
              ? ptBR.contacts.assistedSend.selectedScope(
                  selectedContactIds.length,
                )
              : ptBR.contacts.assistedSend.listScope(listCount)}
          </p>

          {loading ? (
            <p className="text-size-label text-texto2" role="status">
              {ptBR.contacts.assistedSend.loading}
            </p>
          ) : null}
          {prepared ? (
            <div className="space-y-3">
              <p className="text-size-label text-texto2">
                {ptBR.contacts.assistedSend.skippedNoConversation(
                  prepared.skippedNoConversation,
                )}
              </p>
              {prepared.skippedDemo > 0 ? (
                <p className="text-size-caption text-texto2">
                  {ptBR.contacts.assistedSend.skippedDemo(prepared.skippedDemo)}
                </p>
              ) : null}
              {firstItem ? (
                <div className="space-y-1 rounded-control border border-fio bg-fundo p-3">
                  <p className="text-size-caption font-semibold text-texto2">
                    {ptBR.contacts.assistedSend.preview}
                  </p>
                  <p className="whitespace-pre-wrap text-size-label text-marinho">
                    {preview}
                  </p>
                </div>
              ) : (
                <p className="text-size-label text-texto2">
                  {ptBR.contacts.assistedSend.empty}
                </p>
              )}
            </div>
          ) : null}
          {error ? (
            <p className="text-size-label text-alerta" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="secondary"
          >
            {ptBR.contacts.assistedSend.cancel}
          </Button>
          <Button
            disabled={
              loading ||
              !prepared ||
              prepared.items.length === 0 ||
              Boolean(error)
            }
            onClick={beginRun}
            type="button"
          >
            {ptBR.contacts.assistedSend.start(prepared?.items.length ?? 0)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
