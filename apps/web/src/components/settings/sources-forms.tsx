'use client';

import { useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { InlineAddRow } from '@/components/settings/inline-add-row';
import { InlineEditInput } from '@/components/settings/inline-edit-input';
import { Tag } from '@/components/ui/tag';
import {
  addSourceDetailAction,
  setSourceDetailActiveAction,
  updateSourceDetailAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import type { SourceType } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type SourceDetail = {
  id: string;
  source_type: SourceType;
  label: string;
  active: boolean;
};

function SourceDetailRow({
  editable,
  source,
}: {
  editable: boolean;
  source: SourceDetail;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [pending, startTransition] = useTransition();

  async function saveLabel(value: string) {
    const formData = new FormData();
    formData.set('label', value);
    return updateSourceDetailAction(source.id, null, formData);
  }

  function updateActive() {
    const formData = new FormData();
    formData.set('active', String(!source.active));
    startTransition(async () => {
      const result = await setSourceDetailActiveAction(
        source.id,
        null,
        formData,
      );
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      notify.success(ptBR.settings.inlineEdit.saved);
      router.refresh();
    });
  }

  return (
    <li
      className={`flex min-h-13 items-center gap-3 px-6 py-1 ${
        source.active ? '' : 'opacity-60'
      }`}
    >
      <InlineEditInput
        className="min-w-0 flex-1"
        disabled={!editable || pending}
        invalidMessage={ptBR.settings.validation.sourceLabelRequired}
        label={ptBR.settings.sources.label}
        name="label"
        onSave={saveLabel}
        value={source.label}
      />
      {!source.active ? (
        <Tag className="shrink-0">{ptBR.settings.sources.inactive}</Tag>
      ) : null}
      <div className="flex w-8 shrink-0 justify-end">
        {editable ? (
          <DropdownMenu
            label={ptBR.settings.listActions.actionsFor(source.label)}
            trigger={<MoreHorizontal aria-hidden="true" size={16} />}
            triggerRef={triggerRef}
          >
            <DropdownMenuItem onClick={updateActive}>
              {source.active
                ? ptBR.settings.listActions.deactivate
                : ptBR.settings.listActions.activate}
            </DropdownMenuItem>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}

function SourceGroup({
  editable,
  label,
  sourceType,
  sources,
}: {
  editable: boolean;
  label: string;
  sourceType: SourceType;
  sources: SourceDetail[];
}) {
  return (
    <section>
      <div className="px-6 pb-2 pt-4">
        <Tag>{label}</Tag>
      </div>
      <ul className="divide-y divide-fio border-y border-fio">
        {sources.map((source) => (
          <SourceDetailRow
            editable={editable}
            key={source.id}
            source={source}
          />
        ))}
        {sources.length === 0 ? (
          <li className="px-6 py-3 text-body text-texto2">
            {ptBR.settings.sources.noSources}
          </li>
        ) : null}
      </ul>
      {editable ? (
        <div className="px-6 py-2">
          <InlineAddRow
            addLabel={ptBR.settings.sources.add}
            errorMessage={ptBR.settings.sources.addError}
            label={ptBR.settings.sources.label}
            onAdd={(value) => {
              const formData = new FormData();
              formData.set('label', value);
              return addSourceDetailAction(sourceType, null, formData);
            }}
            successMessage={ptBR.settings.sources.added}
          />
        </div>
      ) : null}
    </section>
  );
}

export function SourcesForm({
  editable = true,
  sources,
}: {
  editable?: boolean;
  sources: SourceDetail[];
}) {
  const groups: { sourceType: SourceType; label: string }[] = [
    { sourceType: 'seeds', label: ptBR.settings.sources.groups.seeds },
    { sourceType: 'nets', label: ptBR.settings.sources.groups.nets },
    { sourceType: 'spears', label: ptBR.settings.sources.groups.spears },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.sources.title}</CardTitle>
        <CardDescription>{ptBR.settings.sources.description}</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {groups.map((group) => (
          <SourceGroup
            editable={editable}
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
