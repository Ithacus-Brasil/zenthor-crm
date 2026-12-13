'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  addContactNoteAction,
  addContactTagAction,
  removeContactTagAction,
  updateContactAssigneeAction,
  updateContactStageAction,
} from '@/app/(app)/contatos/actions';
import type { FormActionState } from '@/lib/forms';
import { Textarea } from '@/components/ui/textarea';
import { isTerminalPipelineStage } from '@/lib/contacts/stages';
import { ptBR } from '@/lib/i18n/pt-BR';
import type {
  ContactFormProfile,
  ContactFormTag,
  ContactFormStage,
} from './contact-form';

function useRefreshOnSuccess(state: FormActionState) {
  const router = useRouter();

  useEffect(() => {
    if (state?.ok) {
      router.refresh();
    }
  }, [router, state]);
}

export function ContactStageForm({
  contactId,
  stageId,
  stages,
  compact = false,
}: {
  contactId: string;
  stageId: string | null;
  stages: ContactFormStage[];
  compact?: boolean;
}) {
  const [selectedStageId, setSelectedStageId] = useState(stageId ?? 'none');
  const [state, onSubmit, pending] = useFormAction(
    updateContactStageAction.bind(null, contactId),
  );
  useEffect(() => {
    setSelectedStageId(stageId ?? 'none');
  }, [stageId]);
  useRefreshOnSuccess(state);
  const selectedStage = stages.find((stage) => stage.id === selectedStageId);
  const currentStage = stages.find((stage) => stage.id === stageId);
  const currentTerminalStage =
    currentStage && isTerminalPipelineStage(currentStage.system_kind)
      ? currentStage
      : null;
  const selectableStages = stages.filter(
    (stage) => !isTerminalPipelineStage(stage.system_kind),
  );

  return (
    <form
      className={`flex flex-wrap items-end ${compact ? 'gap-2' : 'gap-3'}`}
      method="post"
      onSubmit={onSubmit}
    >
      <div
        className={
          compact ? 'min-w-0 flex-1 space-y-1' : 'min-w-48 flex-1 space-y-2'
        }
      >
        <Label
          className={compact ? 'sr-only' : undefined}
          htmlFor="contact-stage"
        >
          {ptBR.contacts.fields.stage}
        </Label>
        <Select
          name="stage_id"
          onValueChange={setSelectedStageId}
          value={selectedStageId}
        >
          <SelectTrigger id="contact-stage">
            <SelectValue placeholder={ptBR.contacts.fields.outsidePipeline}>
              {selectedStage &&
              isTerminalPipelineStage(selectedStage.system_kind)
                ? selectedStage.name
                : undefined}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.outsidePipeline}
            </SelectItem>
            {currentTerminalStage ? (
              <SelectItem value={currentTerminalStage.id}>
                {currentTerminalStage.name}
              </SelectItem>
            ) : null}
            {selectableStages.map((stage) => (
              <SelectItem key={stage.id} value={stage.id}>
                {stage.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        disabled={pending}
        size={compact ? 'sm' : 'default'}
        type="submit"
        variant="outline"
      >
        {pending ? ptBR.contacts.fields.saving : ptBR.contacts.fields.saveStage}
      </Button>
      <div className="w-full">
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.stageSaved}
        />
      </div>
    </form>
  );
}

function AssigneeForm({
  contactId,
  assigneeUserId,
  profiles,
}: {
  contactId: string;
  assigneeUserId: string | null;
  profiles: ContactFormProfile[];
}) {
  const [state, onSubmit, pending] = useFormAction(
    updateContactAssigneeAction.bind(null, contactId),
  );
  useRefreshOnSuccess(state);

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      method="post"
      onSubmit={onSubmit}
    >
      <div className="min-w-48 flex-1 space-y-2">
        <Label htmlFor="contact-assignee">
          {ptBR.contacts.fields.assignee}
        </Label>
        <Select defaultValue={assigneeUserId ?? 'none'} name="assignee_id">
          <SelectTrigger id="contact-assignee">
            <SelectValue placeholder={ptBR.contacts.fields.noAssignee} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.noAssignee}
            </SelectItem>
            {profiles.map((profile) => (
              <SelectItem key={profile.id} value={profile.id}>
                {profile.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button disabled={pending} type="submit" variant="outline">
        {pending
          ? ptBR.contacts.fields.saving
          : ptBR.contacts.fields.saveAssignee}
      </Button>
      <div className="w-full">
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.saved}
        />
      </div>
    </form>
  );
}

function ClaimContactForm({ contactId }: { contactId: string }) {
  const [state, onSubmit, pending] = useFormAction(
    updateContactAssigneeAction.bind(null, contactId),
  );
  useRefreshOnSuccess(state);

  return (
    <form method="post" onSubmit={onSubmit}>
      <input name="assignee_id" type="hidden" value="none" />
      <Button disabled={pending} type="submit" variant="outline">
        {pending ? ptBR.contacts.fields.saving : ptBR.contacts.fields.claim}
      </Button>
      <SettingsActionMessage
        state={state}
        successMessage={ptBR.contacts.fields.saved}
      />
    </form>
  );
}

export function ContactAssigneeControl({
  contactId,
  canReassign,
  canClaim,
  assigneeUserId,
  assigneeLabel,
  profiles,
  compact = false,
  onUpdated,
}: {
  contactId: string;
  canReassign: boolean;
  canClaim: boolean;
  assigneeUserId: string | null;
  assigneeLabel: string;
  profiles: ContactFormProfile[];
  compact?: boolean;
  onUpdated?: () => void;
}) {
  if (compact) {
    return (
      <InlineAssigneeControl
        assigneeLabel={assigneeLabel}
        assigneeUserId={assigneeUserId}
        canClaim={canClaim}
        canReassign={canReassign}
        contactId={contactId}
        onUpdated={onUpdated}
        profiles={profiles}
      />
    );
  }

  if (canReassign) {
    return (
      <AssigneeForm
        assigneeUserId={assigneeUserId}
        contactId={contactId}
        profiles={profiles}
      />
    );
  }

  if (canClaim) {
    return <ClaimContactForm contactId={contactId} />;
  }

  return <p className="text-sm text-marinho">{assigneeLabel}</p>;
}

function InlineAssigneeControl({
  contactId,
  canReassign,
  canClaim,
  assigneeUserId,
  assigneeLabel,
  profiles,
  onUpdated,
}: {
  contactId: string;
  canReassign: boolean;
  canClaim: boolean;
  assigneeUserId: string | null;
  assigneeLabel: string;
  profiles: ContactFormProfile[];
  onUpdated?: () => void;
}) {
  const [value, setValue] = useState(assigneeUserId ?? 'none');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setValue(assigneeUserId ?? 'none');
  }, [assigneeUserId]);

  function updateAssignee(assigneeId: string) {
    const previous = value;
    setValue(assigneeId);
    setError(null);
    const formData = new FormData();
    formData.set('assignee_id', assigneeId);

    startTransition(async () => {
      const state = await updateContactAssigneeAction(
        contactId,
        null,
        formData,
      );
      if (state?.ok) {
        onUpdated?.();
      } else {
        setValue(previous);
        setError(state?.error ?? ptBR.contacts.errors.assignee);
      }
    });
  }

  if (canReassign) {
    return (
      <div className="min-w-0 text-right">
        <Select disabled={pending} onValueChange={updateAssignee} value={value}>
          <SelectTrigger
            aria-label={ptBR.contacts.fields.assignee}
            className="ml-auto h-7 w-full justify-end border-transparent bg-transparent px-2 py-1 text-[13px] hover:border-fio hover:bg-branco focus-visible:border-fio focus-visible:ring-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.noAssignee}
            </SelectItem>
            {profiles.map((profile) => (
              <SelectItem key={profile.id} value={profile.id}>
                {profile.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {error ? (
          <p className="mt-1 text-[11px] text-alerta" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (canClaim) {
    return (
      <div className="text-right">
        <button
          className="rounded-control px-2 py-1 text-[13px] font-medium text-marinho hover:bg-faixa disabled:opacity-50"
          disabled={pending}
          onClick={() => updateAssignee('none')}
          type="button"
        >
          {pending ? ptBR.contacts.fields.saving : ptBR.contacts.fields.claim}
        </button>
        {error ? (
          <p className="mt-1 text-[11px] text-alerta" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <span className="block text-right font-medium text-marinho">
      {assigneeLabel}
    </span>
  );
}

function RemoveTagForm({
  contactId,
  tag,
  compact = false,
}: {
  contactId: string;
  tag: ContactFormTag;
  compact?: boolean;
}) {
  const [state, onSubmit, pending] = useFormAction(
    removeContactTagAction.bind(null, contactId),
  );
  useRefreshOnSuccess(state);

  return (
    <>
      <form className="inline-flex" method="post" onSubmit={onSubmit}>
        <input name="tag_id" type="hidden" value={tag.id} />
        <Button
          aria-label={`${ptBR.contacts.fields.removeTag}: ${tag.name}`}
          disabled={pending}
          className={compact ? 'size-6' : undefined}
          size="icon"
          type="submit"
          variant="ghost"
        >
          <X aria-hidden="true" size={14} />
        </Button>
      </form>
      <SettingsActionMessage
        state={state}
        successMessage={ptBR.contacts.fields.saved}
      />
    </>
  );
}

function AddTagForm({
  contactId,
  availableTags,
  compact = false,
}: {
  contactId: string;
  availableTags: ContactFormTag[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [selectedTag, setSelectedTag] = useState('none');
  const [state, onSubmit, pending] = useFormAction(
    addContactTagAction.bind(null, contactId),
    { resetOnSuccess: true },
  );

  useEffect(() => {
    if (state?.ok) {
      setSelectedTag('none');
      router.refresh();
    }
  }, [router, state]);

  if (availableTags.length === 0) {
    return null;
  }

  return (
    <form
      className={
        compact
          ? 'flex min-w-0 flex-wrap items-center gap-2'
          : 'flex flex-wrap items-end gap-2'
      }
      method="post"
      onSubmit={onSubmit}
    >
      <div className={compact ? 'min-w-0 flex-1' : 'min-w-48 flex-1 space-y-2'}>
        <Label
          className={compact ? 'sr-only' : undefined}
          htmlFor="contact-tag"
        >
          {ptBR.contacts.fields.addTag}
        </Label>
        <Select
          name="tag_id"
          onValueChange={setSelectedTag}
          value={selectedTag}
        >
          <SelectTrigger
            className={compact ? 'h-8' : undefined}
            id="contact-tag"
          >
            <SelectValue placeholder={ptBR.contacts.fields.addTag} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{ptBR.contacts.fields.addTag}</SelectItem>
            {availableTags.map((tag) => (
              <SelectItem key={tag.id} value={tag.id}>
                {tag.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        disabled={pending || selectedTag === 'none'}
        size={compact ? 'sm' : undefined}
        type="submit"
        variant="outline"
      >
        {pending
          ? ptBR.contacts.fields.saving
          : compact
            ? 'Adicionar'
            : ptBR.contacts.fields.addTag}
      </Button>
      <div className="w-full">
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.saved}
        />
      </div>
    </form>
  );
}

export function ContactTagEditor({
  contactId,
  currentTags,
  availableTags,
  compact = false,
}: {
  contactId: string;
  currentTags: ContactFormTag[];
  availableTags: ContactFormTag[];
  compact?: boolean;
}) {
  if (compact) {
    return (
      <section
        aria-label={ptBR.contacts.fields.tags}
        className="border-t border-fio pt-3"
      >
        <h3 className="mb-2 text-[12px] font-medium text-texto2">
          {ptBR.contacts.fields.tags}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {currentTags.map((tag) => (
            <div
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px]"
              key={tag.id}
              style={{ borderColor: tag.color, color: tag.color }}
            >
              {tag.name}
              <RemoveTagForm compact contactId={contactId} tag={tag} />
            </div>
          ))}
          {currentTags.length === 0 ? (
            <p className="text-[12px] text-texto2">
              {ptBR.contacts.fields.noCurrentTags}
            </p>
          ) : null}
          {availableTags.length > 0 ? (
            <AddTagForm
              availableTags={availableTags}
              compact
              contactId={contactId}
            />
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.contacts.fields.tags}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {currentTags.map((tag) => (
            <div
              className="inline-flex items-center rounded-full border pl-2.5 text-sm"
              key={tag.id}
              style={{ borderColor: tag.color, color: tag.color }}
            >
              <Badge
                className="border-0 px-0 text-inherit"
                style={{ color: tag.color }}
                variant="outline"
              >
                {tag.name}
              </Badge>
              <RemoveTagForm contactId={contactId} tag={tag} />
            </div>
          ))}
          {currentTags.length === 0 ? (
            <p className="text-sm text-texto2">
              {ptBR.contacts.fields.noCurrentTags}
            </p>
          ) : null}
        </div>
        <AddTagForm availableTags={availableTags} contactId={contactId} />
      </CardContent>
    </Card>
  );
}

export function ContactNoteForm({
  contactId,
  compact = false,
}: {
  contactId: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(
    addContactNoteAction.bind(null, contactId),
    { resetOnSuccess: true },
  );
  const noteRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state?.ok) {
      router.refresh();
    }
  }, [router, state]);

  useEffect(() => {
    if (compact && state?.ok && noteRef.current) {
      noteRef.current.style.height = '';
    }
  }, [compact, state]);

  return compact ? (
    <form
      className="flex flex-wrap items-end gap-2"
      method="post"
      onSubmit={onSubmit}
    >
      <div className="min-w-0 flex-1">
        <Label className="sr-only" htmlFor="contact-note">
          {ptBR.contacts.fields.notePlaceholder}
        </Label>
        <Textarea
          className="min-h-[3.5rem] max-h-32 resize-none overflow-y-auto"
          id="contact-note"
          maxLength={4000}
          name="text"
          placeholder={ptBR.contacts.fields.notePlaceholder}
          onInput={(event) => {
            const textarea = event.currentTarget;
            textarea.style.height = 'auto';
            textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 56), 128)}px`;
          }}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              (!event.ctrlKey && !event.metaKey) ||
              event.repeat ||
              pending
            ) {
              return;
            }

            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          ref={noteRef}
          required
          rows={2}
        />
      </div>
      <Button disabled={pending} size="sm" type="submit">
        {pending ? ptBR.contacts.fields.savingNote : 'Adicionar'}
      </Button>
      <div className="w-full">
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.noteSaved}
        />
      </div>
    </form>
  ) : (
    <form className="space-y-3" method="post" onSubmit={onSubmit}>
      <div className="space-y-2">
        <Label htmlFor="contact-note">
          {ptBR.contacts.fields.notePlaceholder}
        </Label>
        <textarea
          className="min-h-24 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio"
          id="contact-note"
          maxLength={4000}
          name="text"
          required
        />
      </div>
      <Button disabled={pending} type="submit">
        {pending
          ? ptBR.contacts.fields.savingNote
          : ptBR.contacts.fields.saveNote}
      </Button>
      <SettingsActionMessage
        state={state}
        successMessage={ptBR.contacts.fields.noteSaved}
      />
    </form>
  );
}
