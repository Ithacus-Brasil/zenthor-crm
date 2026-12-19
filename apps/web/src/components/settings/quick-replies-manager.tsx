'use client';

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, Zap } from 'lucide-react';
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
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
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
import { PageHeader } from '@/components/app/page-header';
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
import { notify } from '@/lib/notify';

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
          <div className="flex h-10 items-center rounded-control border border-fio bg-branco">
            <span
              aria-hidden="true"
              className="pl-3 text-size-body font-medium text-texto2"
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
          <p className="text-meta text-texto2">
            {ptBR.settings.quickReplies.shortcutHint}
          </p>
          {shortcut && !isValidQuickReplyShortcut(shortcut) ? (
            <p className="text-size-caption text-alerta" role="alert">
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
            <span className="text-meta text-texto2">
              {ptBR.settings.quickReplies.insertVariable}
            </span>
            <Button
              size="sm"
              onClick={() => insertVariable('name')}
              type="button"
              variant="secondary"
            >
              {ptBR.settings.quickReplies.insertName}
            </Button>
            <Button
              size="sm"
              onClick={() => insertVariable('model')}
              type="button"
              variant="secondary"
            >
              {ptBR.settings.quickReplies.insertModel}
            </Button>
            <Button
              size="sm"
              onClick={() => insertVariable('store_name')}
              type="button"
              variant="secondary"
            >
              {ptBR.settings.quickReplies.insertStoreName}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-size-label font-medium text-marinho">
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
            <p className="text-size-caption text-atencao" key={variable}>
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
    startTransition(async () => {
      try {
        const result = await setQuickReplyActiveAction(reply.id, active);
        if (result?.error) {
          notify.error(result.error);
        } else {
          notify.success(ptBR.settings.quickReplies.activeSaved);
          router.refresh();
        }
      } catch {
        notify.error(ptBR.settings.quickReplies.activeUpdated);
      }
    });
  }

  function moveReply(reply: QuickReplyRow, direction: 'up' | 'down') {
    startTransition(async () => {
      try {
        const result = await moveQuickReplyAction(reply.id, direction);
        if (result?.error) {
          notify.error(result.error);
        } else {
          notify.success(ptBR.settings.quickReplies.reordered);
          router.refresh();
        }
      } catch {
        notify.error(ptBR.settings.quickReplies.reorderError);
      }
    });
  }

  function deleteReply() {
    if (!deletingReply) return;
    startTransition(async () => {
      try {
        const result = await deleteQuickReplyAction(deletingReply.id);
        if (result?.error) {
          notify.error(result.error);
          return;
        }
        notify.success(ptBR.settings.quickReplies.deleted);
        setDeletingReply(null);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.quickReplies.deleteError);
      }
    });
  }

  const refreshAfterSave = useCallback(() => {
    router.refresh();
  }, [router]);

  return (
    <>
      <PageHeader
        className="mb-4"
        actions={
          <Button
            onClick={openCreateForm}
            type="button"
            variant="primary"
            iconLeft={Plus}
          >
            {ptBR.settings.quickReplies.newReply}
          </Button>
        }
        subtitle={ptBR.settings.quickReplies.description}
        title={ptBR.settings.quickReplies.title}
      />
      {replies.length === 0 ? (
        <Card>
          <EmptyState
            description={ptBR.settings.quickReplies.noRepliesDescription}
            icon={Zap}
            title={ptBR.settings.quickReplies.noReplies}
          />
        </Card>
      ) : (
        <Table className="min-w-quick-replies-table">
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
                    className="block max-w-dialog-small truncate"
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
                      iconOnly={ArrowUp}
                      type="button"
                      variant="ghost"
                    />
                    <Button
                      aria-label={ptBR.settings.quickReplies.moveDown.replace(
                        '{shortcut}',
                        `/${reply.shortcut}`,
                      )}
                      className="size-8 p-0"
                      disabled={pending || index === replies.length - 1}
                      onClick={() => moveReply(reply, 'down')}
                      iconOnly={ArrowDown}
                      type="button"
                      variant="ghost"
                    />
                    <Button
                      aria-label={`${ptBR.settings.quickReplies.edit} ${reply.title}`}
                      className="size-8 p-0"
                      onClick={() => openEditForm(reply)}
                      iconOnly={Pencil}
                      type="button"
                      variant="ghost"
                    />
                    <Button
                      aria-label={`${ptBR.settings.quickReplies.delete} ${reply.title}`}
                      className="size-8 p-0 text-alerta hover:bg-alerta-fundo active:bg-alerta-fundo-active"
                      onClick={() => {
                        setDeletingReply(reply);
                      }}
                      iconOnly={Trash2}
                      type="button"
                      variant="ghost"
                    />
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
        confirmVariant="destructive-solid"
        onConfirm={deleteReply}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingReply(null);
          }
        }}
        open={deletingReply !== null}
        subtitle={ptBR.settings.quickReplies.deleteConfirm}
        title={ptBR.settings.quickReplies.deleteTitle}
      >
        {deletingReply ? (
          <div className="space-y-3">
            <p className="text-size-label text-texto2">{deletingReply.title}</p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
