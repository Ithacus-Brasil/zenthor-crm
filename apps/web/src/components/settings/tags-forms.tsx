'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  addTagAction,
  deleteTagAction,
  updateTagAction,
} from '@/app/(app)/configuracoes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useSettingsFormAction } from '@/components/settings/use-settings-form-action';
import { ptBR } from '@/lib/i18n/pt-BR';

type Tag = {
  id: string;
  name: string;
  color: string;
};

function TagRow({ tag }: { tag: Tag }) {
  const [color, setColor] = useState(tag.color);
  const [state, onSubmit, pending] = useSettingsFormAction(
    updateTagAction.bind(null, tag.id),
  );
  const [deleteState, deleteOnSubmit, deletePending] = useSettingsFormAction(
    deleteTagAction.bind(null, tag.id),
  );

  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <form
          className="grid flex-1 gap-4 sm:grid-cols-[2fr_auto_auto]"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={`tag-name-${tag.id}`}>
              {ptBR.settings.tags.name}
            </Label>
            <Input
              defaultValue={tag.name}
              id={`tag-name-${tag.id}`}
              name="name"
              required
              type="text"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`tag-color-${tag.id}`}>
              {ptBR.settings.tags.color}
            </Label>
            <Input
              defaultValue={tag.color}
              id={`tag-color-${tag.id}`}
              name="color"
              onChange={(event) => setColor(event.target.value)}
              required
              type="color"
            />
          </div>
          <span
            aria-hidden="true"
            className="h-10 w-10 self-end rounded-md border border-neutral-300"
            style={{ backgroundColor: color }}
          />
          <Button disabled={pending} type="submit" variant="outline">
            {ptBR.settings.tags.save}
          </Button>
          <div className="sm:col-span-3">
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.settings.tags.saved}
            />
          </div>
        </form>
        <form method="post" onSubmit={deleteOnSubmit}>
          <Button disabled={deletePending} type="submit" variant="destructive">
            {ptBR.settings.tags.delete}
          </Button>
          <SettingsActionMessage
            state={deleteState}
            successMessage={ptBR.settings.tags.deleted}
          />
        </form>
      </div>
    </li>
  );
}

export function TagsForm({ tags }: { tags: Tag[] }) {
  const [addColor, setAddColor] = useState('#64748b');
  const [state, onSubmit, pending] = useSettingsFormAction(addTagAction, {
    resetOnSuccess: true,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.tags.title}</CardTitle>
        <CardDescription>{ptBR.settings.tags.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {tags.length > 0 ? (
          <ul className="space-y-3">
            {tags.map((tag) => (
              <TagRow key={JSON.stringify(tag)} tag={tag} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-600">
            {ptBR.settings.tags.noTags}
          </p>
        )}
        <form
          className="grid gap-4 border-t border-neutral-200 pt-5 sm:grid-cols-[2fr_auto_auto]"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-tag-name">{ptBR.settings.tags.name}</Label>
            <Input id="new-tag-name" name="name" required type="text" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-tag-color">{ptBR.settings.tags.color}</Label>
            <Input
              defaultValue="#64748b"
              id="new-tag-color"
              name="color"
              onChange={(event) => setAddColor(event.target.value)}
              required
              type="color"
            />
          </div>
          <span
            aria-hidden="true"
            className="h-10 w-10 self-end rounded-md border border-neutral-300"
            style={{ backgroundColor: addColor }}
          />
          <Button disabled={pending} type="submit">
            {ptBR.settings.tags.add}
          </Button>
          <div className="sm:col-span-3">
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.settings.tags.added}
            />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
