'use client';

import { useEffect, useState } from 'react';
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
}: {
  contactId: string;
  stageId: string | null;
  stages: ContactFormStage[];
}) {
  const [state, onSubmit, pending] = useFormAction(
    updateContactStageAction.bind(null, contactId),
  );
  useRefreshOnSuccess(state);

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      method="post"
      onSubmit={onSubmit}
    >
      <div className="min-w-48 flex-1 space-y-2">
        <Label htmlFor="contact-stage">{ptBR.contacts.fields.stage}</Label>
        <Select defaultValue={stageId ?? 'none'} name="stage_id">
          <SelectTrigger id="contact-stage">
            <SelectValue placeholder={ptBR.contacts.fields.outsidePipeline} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.outsidePipeline}
            </SelectItem>
            {stages.map((stage) => (
              <SelectItem key={stage.id} value={stage.id}>
                {stage.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button disabled={pending} type="submit" variant="outline">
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
}: {
  contactId: string;
  canReassign: boolean;
  canClaim: boolean;
  assigneeUserId: string | null;
  assigneeLabel: string;
  profiles: ContactFormProfile[];
}) {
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

  return <p className="text-sm text-neutral-700">{assigneeLabel}</p>;
}

function RemoveTagForm({
  contactId,
  tag,
}: {
  contactId: string;
  tag: ContactFormTag;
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
}: {
  contactId: string;
  availableTags: ContactFormTag[];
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
      className="flex flex-wrap items-end gap-2"
      method="post"
      onSubmit={onSubmit}
    >
      <div className="min-w-48 flex-1 space-y-2">
        <Label htmlFor="contact-tag">{ptBR.contacts.fields.addTag}</Label>
        <Select
          name="tag_id"
          onValueChange={setSelectedTag}
          value={selectedTag}
        >
          <SelectTrigger id="contact-tag">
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
        type="submit"
        variant="outline"
      >
        {pending ? ptBR.contacts.fields.saving : ptBR.contacts.fields.addTag}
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
}: {
  contactId: string;
  currentTags: ContactFormTag[];
  availableTags: ContactFormTag[];
}) {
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
            <p className="text-sm text-neutral-600">
              {ptBR.contacts.fields.noCurrentTags}
            </p>
          ) : null}
        </div>
        <AddTagForm availableTags={availableTags} contactId={contactId} />
      </CardContent>
    </Card>
  );
}

export function ContactNoteForm({ contactId }: { contactId: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(
    addContactNoteAction.bind(null, contactId),
    { resetOnSuccess: true },
  );

  useEffect(() => {
    if (state?.ok) {
      router.refresh();
    }
  }, [router, state]);

  return (
    <form className="space-y-3" method="post" onSubmit={onSubmit}>
      <div className="space-y-2">
        <Label htmlFor="contact-note">
          {ptBR.contacts.fields.notePlaceholder}
        </Label>
        <textarea
          className="min-h-24 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-200"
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
