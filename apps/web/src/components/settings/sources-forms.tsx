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
import { Label } from '@/components/ui/label';
import {
  addSourceDetailAction,
  setSourceDetailActiveAction,
  updateSourceDetailAction,
} from '@/app/(app)/configuracoes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useSettingsFormAction } from '@/components/settings/use-settings-form-action';
import type { SourceType } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';

type SourceDetail = {
  id: string;
  source_type: SourceType;
  label: string;
  active: boolean;
};

function SourceDetailRow({ source }: { source: SourceDetail }) {
  const [state, onSubmit, pending] = useSettingsFormAction(
    updateSourceDetailAction.bind(null, source.id),
  );
  const [activeState, activeOnSubmit, activePending] =
    useSettingsFormAction(
      setSourceDetailActiveAction.bind(null, source.id),
    );

  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-4">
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
          <Button disabled={pending} type="submit" variant="outline">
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
            variant="outline"
          >
            {ptBR.settings.sources.save}
          </Button>
          <SettingsActionMessage
            state={activeState}
            successMessage={ptBR.settings.sources.saved}
          />
        </form>
      </div>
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
  const [state, onSubmit, pending] = useSettingsFormAction(
    addSourceDetailAction.bind(null, sourceType),
  );

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold text-neutral-950">{label}</h2>
      {sources.length > 0 ? (
        <ul className="space-y-3">
          {sources.map((source) => (
            <SourceDetailRow
              key={JSON.stringify(source)}
              source={source}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">
          {ptBR.settings.sources.noSources}
        </p>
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
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.sources.title}</CardTitle>
        <CardDescription>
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
