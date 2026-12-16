'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SettingsLabel as Label } from '@/components/settings/settings-label';
import {
  addTagAction,
  deleteTagAction,
  updateTagAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import { ptBR } from '@/lib/i18n/pt-BR';

type Tag = {
  id: string;
  name: string;
  color: string;
};

function TagRow({ tag }: { tag: Tag }) {
  const [color, setColor] = useState(tag.color);
  const [state, onSubmit, pending] = useFormAction(
    updateTagAction.bind(null, tag.id),
  );
  const [deleteState, deleteOnSubmit, deletePending] = useFormAction(
    deleteTagAction.bind(null, tag.id),
  );

  return (
    <li className="rounded-card border border-fio bg-branco p-4">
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
            className="h-10 w-10 self-end rounded-md border border-fio"
            style={{ backgroundColor: color }}
          />
          <Button disabled={pending} type="submit" variant="secondary">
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
          <Button
            className="text-alerta"
            disabled={deletePending}
            type="submit"
            variant="secondary"
          >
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
  const [addColor, setAddColor] = useState('');
  const [state, onSubmit, pending] = useFormAction(addTagAction, {
    resetOnSuccess: true,
  });

  useEffect(() => {
    if (!state || state.ok) {
      setAddColor(
        getComputedStyle(document.documentElement)
          .getPropertyValue('--color-marinho')
          .trim(),
      );
    }
  }, [state]);

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.tags.title}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.tags.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {tags.length > 0 ? (
          <ul className="space-y-3">
            {tags.map((tag) => (
              <TagRow key={JSON.stringify(tag)} tag={tag} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-texto2">{ptBR.settings.tags.noTags}</p>
        )}
        <form
          className="grid gap-4 border-t border-fio pt-5 sm:grid-cols-[2fr_auto_auto]"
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
              onChange={(event) => setAddColor(event.target.value)}
              required
              id="new-tag-color"
              name="color"
              value={addColor}
              type="color"
            />
          </div>
          <span
            aria-hidden="true"
            className="h-10 w-10 self-end rounded-md border border-fio"
            style={{ backgroundColor: addColor || 'var(--color-marinho)' }}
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
