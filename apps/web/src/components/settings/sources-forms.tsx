'use client';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { SettingsLabel as Label } from '@/components/settings/settings-label';
import { Tag } from '@/components/ui/tag';
import {
  addSourceDetailAction,
  setSourceDetailActiveAction,
  updateSourceDetailAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import type { SourceType } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';

type SourceDetail = {
  id: string;
  source_type: SourceType;
  label: string;
  active: boolean;
};

function SourceDetailRow({ source }: { source: SourceDetail }) {
  const [state, onSubmit, pending] = useFormAction(
    updateSourceDetailAction.bind(null, source.id),
  );
  const [activeState, activeOnSubmit, activePending] = useFormAction(
    setSourceDetailActiveAction.bind(null, source.id),
  );

  return (
    <li className="rounded-card border border-fio bg-branco p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <form
          className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor={`source-label-${source.id}`}>
              {ptBR.settings.sources.label}
            </Label>
            <Input
              defaultValue={source.label}
              id={`source-label-${source.id}`}
              name="label"
              required
              type="text"
            />
          </div>
          <Button disabled={pending} type="submit" variant="secondary">
            {ptBR.settings.sources.save}
          </Button>
          <SettingsActionMessage
            state={state}
            successMessage={ptBR.settings.sources.saved}
          />
        </form>
        <form
          className="flex items-center gap-2"
          method="post"
          onSubmit={activeOnSubmit}
        >
          <Checkbox
            defaultChecked={source.active}
            id={`source-active-${source.id}`}
            name="active"
            value="true"
          />
          <Label htmlFor={`source-active-${source.id}`}>
            {ptBR.settings.sources.active}
          </Label>
          <Button
            disabled={activePending}
            size="sm"
            type="submit"
            variant="secondary"
          >
            {ptBR.settings.sources.save}
          </Button>
          <SettingsActionMessage
            state={activeState}
            successMessage={ptBR.settings.sources.saved}
          />
        </form>
      </div>
      <Tag
        className={
          source.active
            ? 'mt-3 bg-verde/8 text-verde'
            : 'mt-3 bg-faixa text-texto2'
        }
      >
        {source.active
          ? ptBR.settings.sources.active
          : ptBR.settings.users.inactive}
      </Tag>
    </li>
  );
}

function SourceGroup({
  sourceType,
  label,
  sources,
}: {
  sourceType: SourceType;
  label: string;
  sources: SourceDetail[];
}) {
  const [state, onSubmit, pending] = useFormAction(
    addSourceDetailAction.bind(null, sourceType),
    { resetOnSuccess: true },
  );

  return (
    <section className="space-y-4">
      <h2 className="text-[15px] font-semibold leading-[1.35] text-marinho">
        {label}
      </h2>
      {sources.length > 0 ? (
        <ul className="space-y-3">
          {sources.map((source) => (
            <SourceDetailRow key={JSON.stringify(source)} source={source} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-texto2">{ptBR.settings.sources.noSources}</p>
      )}
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        method="post"
        onSubmit={onSubmit}
      >
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor={`new-source-${sourceType}`}>
            {ptBR.settings.sources.label}
          </Label>
          <Input
            id={`new-source-${sourceType}`}
            name="label"
            required
            type="text"
          />
        </div>
        <Button disabled={pending} type="submit">
          {ptBR.settings.sources.add}
        </Button>
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.settings.sources.added}
        />
      </form>
    </section>
  );
}

export function SourcesForm({ sources }: { sources: SourceDetail[] }) {
  const groups: { sourceType: SourceType; label: string }[] = [
    { sourceType: 'seeds', label: ptBR.settings.sources.groups.seeds },
    { sourceType: 'nets', label: ptBR.settings.sources.groups.nets },
    { sourceType: 'spears', label: ptBR.settings.sources.groups.spears },
  ];

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.sources.title}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.sources.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-8">
        {groups.map((group) => (
          <SourceGroup
            key={group.sourceType}
            label={group.label}
            sourceType={group.sourceType}
            sources={sources.filter(
              (source) => source.source_type === group.sourceType,
            )}
          />
        ))}
      </CardContent>
    </Card>
  );
}
