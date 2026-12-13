'use client';

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { useFormAction } from '@/components/forms/use-form-action';
import { QuickReplyPreview } from '@/components/quick-reply-preview';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { SettingsLabel } from '@/components/settings/settings-label';
import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import {
  createQuickReplyAction,
  deleteQuickReplyAction,
  moveQuickReplyAction,
  setQuickReplyActiveAction,
  updateQuickReplyAction,
} from '@/app/(app)/ajustes/quick-replies-actions';
import {
  isValidQuickReplyShortcut,
  normalizeQuickReplyShortcut,
  unknownQuickReplyVariables,
  type QuickReplyRow,
} from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';

type QuickReplyFormModalProps = {
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  open: boolean;
  reply: QuickReplyRow | null;
  storeName: string | null;
};

function QuickReplyFormModal({
  onOpenChange,
  onSaved,
  open,
  reply,
  storeName,
}: QuickReplyFormModalProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [shortcut, setShortcut] = useState(reply?.shortcut ?? '');
  const [title, setTitle] = useState(reply?.title ?? '');
  const [body, setBody] = useState(reply?.body ?? '');
  const [active, setActive] = useState(reply?.active ?? true);
  const action = useMemo(
    () =>
      reply
        ? updateQuickReplyAction.bind(null, reply.id)
        : createQuickReplyAction,
    [reply],
  );
  const [state, onSubmit, pending] = useFormAction(action);
  const unknownVariables = unknownQuickReplyVariables(body);
  const valid =
    isValidQuickReplyShortcut(shortcut) &&
    title.trim().length > 0 &&
    title.length <= 80 &&
    body.trim().length > 0 &&
    body.length <= 4096;

  useEffect(() => {
    if (!open) return;
    setShortcut(reply?.shortcut ?? '');
    setTitle(reply?.title ?? '');
    setBody(reply?.body ?? '');
    setActive(reply?.active ?? true);
  }, [open, reply]);

  useEffect(() => {
    if (!state?.ok) return;
    onSaved();
    onOpenChange(false);
  }, [onOpenChange, onSaved, state]);

  function insertVariable(variable: 'name' | 'model' | 'store_name') {
    const token = `{${variable}}`;
    const textarea = bodyRef.current;
    const start = textarea?.selectionStart ?? body.length;
    const end = textarea?.selectionEnd ?? start;
    const nextBody = `${body.slice(0, start)}${token}${body.slice(end)}`;
    setBody(nextBody);
    requestAnimationFrame(() => {
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <Modal
      cancelLabel={ptBR.settings.quickReplies.cancel}
      confirmDisabled={pending || !valid}
      confirmLabel={ptBR.settings.quickReplies.save}
      onConfirm={() => formRef.current?.requestSubmit()}
      onOpenChange={onOpenChange}
      open={open}
      scrollableBody
      subtitle={ptBR.settings.quickReplies.description}
      title={
        reply
          ? ptBR.settings.quickReplies.editTitle
          : ptBR.settings.quickReplies.newReply
      }
    >
      <form
        className="space-y-4"
        method="post"
        onSubmit={onSubmit}
        ref={formRef}
      >
        <div className="space-y-2">
          <SettingsLabel htmlFor="quick-reply-shortcut">
            {ptBR.settings.quickReplies.shortcut}
          </SettingsLabel>
          <div className="flex h-10 items-center rounded-control border border-fio bg-fundo">
            <span
              aria-hidden="true"
              className="pl-3 text-[14px] font-medium text-texto2"
            >
              /
            </span>
            <Input
              autoCapitalize="none"
              autoComplete="off"
              className="border-0 bg-transparent focus-visible:ring-0"
              id="quick-reply-shortcut"
              maxLength={32}
              name="shortcut"
              onChange={(event) =>
                setShortcut(normalizeQuickReplyShortcut(event.target.value))
              }
              required
              value={shortcut}
            />
          </div>
          <p className="text-[11px] text-texto2">
            {ptBR.settings.quickReplies.shortcutHint}
          </p>
          {shortcut && !isValidQuickReplyShortcut(shortcut) ? (
            <p className="text-[12px] text-alerta" role="alert">
              {ptBR.settings.quickReplies.invalidShortcut}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <SettingsLabel htmlFor="quick-reply-title">
            {ptBR.settings.quickReplies.titleField}
          </SettingsLabel>
          <Input
            id="quick-reply-title"
            maxLength={80}
            name="title"
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
        </div>

        <div className="space-y-2">
          <SettingsLabel htmlFor="quick-reply-body">
            {ptBR.settings.quickReplies.message}
          </SettingsLabel>
          <Textarea
            id="quick-reply-body"
            maxLength={4096}
            name="body"
            onChange={(event) => setBody(event.target.value)}
            ref={bodyRef}
            required
            rows={5}
            value={body}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-texto2">
              {ptBR.settings.quickReplies.insertVariable}
            </span>
            <Button
              className="h-7 px-2 text-[11px]"
              onClick={() => insertVariable('name')}
              type="button"
              variant="outline"
            >
              {ptBR.settings.quickReplies.insertName}
            </Button>
            <Button
              className="h-7 px-2 text-[11px]"
              onClick={() => insertVariable('model')}
              type="button"
              variant="outline"
            >
              {ptBR.settings.quickReplies.insertModel}
            </Button>
            <Button
              className="h-7 px-2 text-[11px]"
              onClick={() => insertVariable('store_name')}
              type="button"
              variant="outline"
            >
              {ptBR.settings.quickReplies.insertStoreName}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[13px] font-medium text-marinho">
            {ptBR.settings.quickReplies.preview}
          </p>
          <div className="min-h-14 rounded-control border border-fio bg-fundo p-3">
            <QuickReplyPreview
              body={body}
              context={{
                contactName: 'Mariana',
                model: 'ZTX',
                storeName,
              }}
            />
          </div>
          {unknownVariables.map((variable) => (
            <p className="text-[12px] text-atencao" key={variable}>
              {ptBR.settings.quickReplies.unknownVariable.replace(
                '{variable}',
                `{${variable}}`,
              )}
            </p>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-control border border-fio p-3">
          <SettingsLabel htmlFor="quick-reply-active">
            {ptBR.settings.quickReplies.active}
          </SettingsLabel>
          <Toggle
            aria-label={ptBR.settings.quickReplies.active}
            checked={active}
            id="quick-reply-active"
            onCheckedChange={setActive}
          />
          <input
            name="active"
            type="hidden"
            value={active ? 'true' : 'false'}
          />
        </div>
        <SettingsActionMessage
          state={state}
          successMessage={
            reply
              ? ptBR.settings.quickReplies.saved
              : ptBR.settings.quickReplies.created
          }
        />
      </form>
    </Modal>
  );
}

export function QuickRepliesManager({
  replies,
  storeName,
}: {
  replies: QuickReplyRow[];
  storeName: string | null;
}) {
  const router = useRouter();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingReply, setEditingReply] = useState<QuickReplyRow | null>(null);
  const [deletingReply, setDeletingReply] = useState<QuickReplyRow | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function openCreateForm() {
    setEditingReply(null);
    setEditorOpen(true);
  }

  function openEditForm(reply: QuickReplyRow) {
    setEditingReply(reply);
    setEditorOpen(true);
  }

  function changeActive(reply: QuickReplyRow, active: boolean) {
    setActionError(null);
    startTransition(async () => {
      const result = await setQuickReplyActiveAction(reply.id, active);
      if (result?.error) setActionError(result.error);
      else router.refresh();
    });
  }

  function moveReply(reply: QuickReplyRow, direction: 'up' | 'down') {
    setActionError(null);
    startTransition(async () => {
      const result = await moveQuickReplyAction(reply.id, direction);
      if (result?.error) setActionError(result.error);
      else router.refresh();
    });
  }

  function deleteReply() {
    if (!deletingReply) return;
    startTransition(async () => {
      const result = await deleteQuickReplyAction(deletingReply.id);
      if (result?.error) {
        setActionError(result.error);
        return;
      }
      setDeletingReply(null);
      router.refresh();
    });
  }

  const refreshAfterSave = useCallback(() => {
    setActionError(null);
    router.refresh();
  }, [router]);

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <SettingsPageHeader
          description={ptBR.settings.quickReplies.description}
          title={ptBR.settings.quickReplies.title}
        />
        <Button onClick={openCreateForm} type="button" variant="primary">
          <Plus aria-hidden="true" size={16} />
          {ptBR.settings.quickReplies.newReply}
        </Button>
      </div>
      {actionError ? (
        <p
          aria-live="polite"
          className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-[13px] text-alerta"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}
      {replies.length === 0 ? (
        <div className="rounded-card border border-fio bg-branco p-8 text-center text-[13px] text-texto2">
          {ptBR.settings.quickReplies.noReplies}
        </div>
      ) : (
        <Table className="min-w-[850px]">
          <caption className="sr-only">
            {ptBR.settings.quickReplies.title}
          </caption>
          <TableHeader>
            <TableRow>
              <TableHead>{ptBR.settings.quickReplies.shortcut}</TableHead>
              <TableHead>{ptBR.settings.quickReplies.titleField}</TableHead>
              <TableHead>{ptBR.settings.quickReplies.message}</TableHead>
              <TableHead>{ptBR.settings.quickReplies.active}</TableHead>
              <TableHead>{ptBR.settings.quickReplies.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {replies.map((reply, index) => (
              <TableRow key={reply.id}>
                <TableCell className="whitespace-nowrap font-medium">
                  /{reply.shortcut}
                </TableCell>
                <TableCell className="font-medium">{reply.title}</TableCell>
                <TableCell>
                  <span
                    className="block max-w-[420px] truncate"
                    title={reply.body}
                  >
                    {reply.body}
                  </span>
                </TableCell>
                <TableCell>
                  <Toggle
                    aria-label={`${ptBR.settings.quickReplies.active}: ${reply.title}`}
                    checked={reply.active}
                    disabled={pending}
                    onCheckedChange={(checked) => changeActive(reply, checked)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button
                      aria-label={ptBR.settings.quickReplies.moveUp.replace(
                        '{shortcut}',
                        `/${reply.shortcut}`,
                      )}
                      className="size-8 p-0"
                      disabled={pending || index === 0}
                      onClick={() => moveReply(reply, 'up')}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <ArrowUp aria-hidden="true" size={15} />
                    </Button>
                    <Button
                      aria-label={ptBR.settings.quickReplies.moveDown.replace(
                        '{shortcut}',
                        `/${reply.shortcut}`,
                      )}
                      className="size-8 p-0"
                      disabled={pending || index === replies.length - 1}
                      onClick={() => moveReply(reply, 'down')}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <ArrowDown aria-hidden="true" size={15} />
                    </Button>
                    <Button
                      aria-label={`${ptBR.settings.quickReplies.edit} ${reply.title}`}
                      className="size-8 p-0"
                      onClick={() => openEditForm(reply)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil aria-hidden="true" size={15} />
                    </Button>
                    <Button
                      aria-label={`${ptBR.settings.quickReplies.delete} ${reply.title}`}
                      className="size-8 p-0 text-alerta"
                      onClick={() => {
                        setActionError(null);
                        setDeletingReply(reply);
                      }}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" size={15} />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {editorOpen ? (
        <QuickReplyFormModal
          onOpenChange={setEditorOpen}
          onSaved={refreshAfterSave}
          open={editorOpen}
          reply={editingReply}
          storeName={storeName}
        />
      ) : null}
      <Modal
        cancelLabel={ptBR.settings.quickReplies.cancel}
        confirmDisabled={pending}
        confirmLabel={ptBR.settings.quickReplies.confirmDelete}
        onConfirm={deleteReply}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingReply(null);
            setActionError(null);
          }
        }}
        open={deletingReply !== null}
        subtitle={ptBR.settings.quickReplies.deleteConfirm}
        title={ptBR.settings.quickReplies.deleteTitle}
      >
        {deletingReply ? (
          <div className="space-y-3">
            <p className="text-[13px] text-texto2">{deletingReply.title}</p>
            {actionError ? (
              <p className="text-[12px] text-alerta" role="alert">
                {actionError}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
