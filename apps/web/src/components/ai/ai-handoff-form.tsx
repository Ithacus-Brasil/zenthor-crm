'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  setRoundRobinPoolAction,
  updateAiSettingsAction,
} from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { AiSection, aiSectionRowClass } from '@/components/ai/ai-section';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import type {
  AiProfileRow,
  AiSettingsRow,
  AiWorkshopProfileRow,
} from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';

const copy = ptBR.aiSettings.pages.handoff;

type AiHandoffFormProps = {
  settings: AiSettingsRow;
  profiles: AiProfileRow[];
  workshopProfiles: AiWorkshopProfileRow[];
  updatedLabel: string;
};

const handoffTriggers = [
  ['handoff_on_qualified', ptBR.aiSettings.pages.handoff.qualified],
  ['handoff_on_visit_scheduled', ptBR.aiSettings.pages.handoff.visitScheduled],
] as const;

export function AiHandoffForm({
  settings,
  profiles,
  workshopProfiles,
  updatedLabel,
}: AiHandoffFormProps) {
  const router = useRouter();
  const initialSettings = {
    handoff_on_qualified: settings.handoff_on_qualified,
    handoff_on_visit_scheduled: settings.handoff_on_visit_scheduled,
    workshop_user_id: settings.workshop_user_id,
    handoff_alert_minutes: settings.handoff_alert_minutes,
    handoff_notes: settings.handoff_notes,
  };
  const initialPool = profiles
    .filter((profile) => profile.rr_enabled)
    .sort((left, right) => (left.rr_order ?? 0) - (right.rr_order ?? 0))
    .map((profile) => profile.id);
  const [savedSettings, setSavedSettings] = useState(initialSettings);
  const [values, setValues] = useState(initialSettings);
  const [savedPool, setSavedPool] = useState(initialPool);
  const [pool, setPool] = useState(initialPool);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const settingsDirty =
    JSON.stringify(savedSettings) !== JSON.stringify(values);
  const rotationDirty = JSON.stringify(savedPool) !== JSON.stringify(pool);
  const dirty = settingsDirty || rotationDirty;

  function movePoolUser(id: string, direction: -1 | 1) {
    setPool((current) => {
      const index = current.indexOf(id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) {
        return current;
      }
      const reordered = [...current];
      [reordered[index], reordered[nextIndex]] = [
        reordered[nextIndex]!,
        reordered[index]!,
      ];
      return reordered;
    });
  }

  function save() {
    setError(null);
    if (rotationDirty && pool.length === 0) {
      setError(copy.emptyPool);
      return;
    }

    const submittedSettings = values;
    const submittedPool = [...pool];
    startTransition(() => {
      void (async () => {
        let didSaveSettings = false;
        if (settingsDirty) {
          const settingsResult = await updateAiSettingsAction(
            'handoff',
            submittedSettings,
          );
          if ('error' in settingsResult) {
            notify.error(settingsResult.error);
            return;
          }
          didSaveSettings = true;
        }

        if (rotationDirty) {
          const poolResult = await setRoundRobinPoolAction(submittedPool);
          if ('error' in poolResult) {
            if (didSaveSettings) {
              setSavedSettings(submittedSettings);
              notify.error(`${copy.poolPartialError} ${poolResult.error}`);
            } else {
              notify.error(poolResult.error);
            }
            return;
          }
        }

        setSavedSettings(submittedSettings);
        setSavedPool(submittedPool);
        notify.success(ptBR.aiSettings.common.saveSuccess);
        router.refresh();
      })().catch(() => notify.error(ptBR.aiSettings.common.saveError));
    });
  }

  const displayProfiles = [
    ...pool
      .map((id) => profiles.find((profile) => profile.id === id))
      .filter((profile): profile is AiProfileRow => profile !== undefined),
    ...profiles.filter((profile) => !pool.includes(profile.id)),
  ];
  return (
    <div className="w-full max-w-form-ai space-y-4">
      <AiPageHeader
        description={copy.description}
        dirty={dirty}
        enabled={settings.enabled}
        onSave={save}
        saving={pending}
        title={copy.title}
      />
      {error ? (
        <p
          className="rounded-card border border-alerta-borda bg-alerta-fundo px-5 py-3 text-size-label text-alerta"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <AiSection description={copy.whenDescription} title={copy.whenTitle}>
        <div className="mt-3">
          {handoffTriggers.map(([key, label]) => (
            <label className={aiSectionRowClass} key={key}>
              <span className="min-w-0 flex-1">{label}</span>
              <Toggle
                aria-label={label}
                checked={values[key]}
                onCheckedChange={(checked) =>
                  setValues((current) => ({ ...current, [key]: checked }))
                }
              />
            </label>
          ))}
        </div>
      </AiSection>
      <AiSection
        description={copy.workshopDescription}
        title={copy.workshopTitle}
      >
        <div className="mt-3">
          <div className={aiSectionRowClass}>
            <Label className="min-w-0 flex-1" htmlFor="ai-workshop-user">
              {copy.workshopUser}
            </Label>
            <div className="w-56 shrink-0">
              <Select
                disabled={pending}
                onValueChange={(value) =>
                  setValues((current) => ({
                    ...current,
                    workshop_user_id: value === 'none' ? null : value,
                  }))
                }
                value={values.workshop_user_id ?? 'none'}
              >
                <SelectTrigger
                  aria-label={copy.workshopUser}
                  id="ai-workshop-user"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{copy.workshopNone}</SelectItem>
                  {workshopProfiles.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className={aiSectionRowClass}>
            <Label
              className="min-w-0 flex-1"
              htmlFor="ai-handoff-alert-minutes"
            >
              {copy.alertMinutes}
            </Label>
            <div className="flex shrink-0 items-center gap-2">
              <Input
                className="w-24"
                id="ai-handoff-alert-minutes"
                max={240}
                min={1}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    handoff_alert_minutes: Number(event.target.value),
                  }))
                }
                type="number"
                value={values.handoff_alert_minutes}
              />
              <span className="text-size-label text-texto2">
                {copy.minutes}
              </span>
            </div>
          </div>
        </div>
      </AiSection>
      <AiSection description={copy.roundRobinNote} title={copy.roundRobinTitle}>
        <ul className="mt-3">
          {displayProfiles.map((profile) => {
            const poolIndex = pool.indexOf(profile.id);
            const selected = poolIndex >= 0;
            return (
              <li className={aiSectionRowClass} key={profile.id}>
                <span
                  aria-hidden="true"
                  className="w-5 shrink-0 text-size-caption font-medium text-texto2"
                >
                  {selected ? poolIndex + 1 : '–'}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    !selected && 'text-texto2',
                  )}
                >
                  {profile.full_name}
                </span>
                <div className="flex shrink-0 items-center">
                  <Button
                    aria-label={`${copy.moveUp}: ${profile.full_name}`}
                    disabled={!selected || poolIndex === 0}
                    onClick={() => movePoolUser(profile.id, -1)}
                    iconOnly={ChevronUp}
                    size="sm"
                    type="button"
                    variant="ghost"
                  />
                  <Button
                    aria-label={`${copy.moveDown}: ${profile.full_name}`}
                    disabled={!selected || poolIndex === pool.length - 1}
                    onClick={() => movePoolUser(profile.id, 1)}
                    iconOnly={ChevronDown}
                    size="sm"
                    type="button"
                    variant="ghost"
                  />
                </div>
                <span className="shrink-0 text-size-caption text-texto2">
                  {copy.receivesLeads}
                </span>
                <Toggle
                  aria-label={`${copy.receivesLeads}: ${profile.full_name}`}
                  checked={selected}
                  onCheckedChange={(checked) =>
                    setPool((current) =>
                      checked
                        ? [...current, profile.id]
                        : current.filter((id) => id !== profile.id),
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
        {pool.length === 0 ? (
          <p
            className="border-t border-fio pt-2.5 text-size-label text-alerta"
            role="status"
          >
            {copy.emptyPool}
          </p>
        ) : null}
      </AiSection>
      <AiSection
        description={copy.notesDescription}
        title={copy.notes}
        titleId="ai-handoff-notes-title"
      >
        <Textarea
          aria-labelledby="ai-handoff-notes-title"
          className="mt-3"
          id="ai-handoff-notes"
          maxLength={1000}
          onChange={(event) =>
            setValues((current) => ({
              ...current,
              handoff_notes: event.target.value,
            }))
          }
          placeholder={copy.notesPlaceholder}
          value={values.handoff_notes}
        />
      </AiSection>
      <AiPageFooter
        dirty={dirty}
        onSave={save}
        saving={pending}
        text={updatedLabel}
      />
    </div>
  );
}
