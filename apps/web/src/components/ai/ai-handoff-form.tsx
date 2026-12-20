'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  setRoundRobinPoolAction,
  updateAiSettingsAction,
} from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
      setError(ptBR.aiSettings.pages.handoff.emptyPool);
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
              notify.error(
                `${ptBR.aiSettings.pages.handoff.poolPartialError} ${poolResult.error}`,
              );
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
    <div className="w-full max-w-form-ai space-y-6">
      <AiPageHeader
        description={ptBR.aiSettings.pages.handoff.description}
        dirty={dirty}
        enabled={settings.enabled}
        onSave={save}
        saving={pending}
        title={ptBR.aiSettings.pages.handoff.title}
      />
      {error ? (
        <Card
          className="border-alerta/20 bg-alerta/8 p-4 text-size-label text-alerta"
          role="alert"
        >
          {error}
        </Card>
      ) : null}
      <Card className="space-y-1 border-fio bg-branco p-5">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          {ptBR.aiSettings.pages.handoff.whenTitle}
        </h2>
        <div className="divide-y divide-fio">
          {handoffTriggers.map(([key, label]) => (
            <label
              className="flex items-center justify-between gap-4 py-3 text-size-label text-marinho"
              key={key}
            >
              <span>{label}</span>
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
      </Card>
      <Card className="space-y-4 border-fio bg-branco p-5">
        <div className="space-y-2">
          <Label htmlFor="ai-workshop-user">
            {ptBR.aiSettings.pages.handoff.workshopUser}
          </Label>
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
              aria-label={ptBR.aiSettings.pages.handoff.workshopUser}
              id="ai-workshop-user"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nenhum</SelectItem>
              {workshopProfiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.full_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-handoff-alert-minutes">
            {ptBR.aiSettings.pages.handoff.alertMinutes}
          </Label>
          <Input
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
        </div>
      </Card>
      <Card className="space-y-4 border-fio bg-branco p-5">
        <div>
          <h2 className="text-size-card-subtitle font-semibold text-marinho">
            {ptBR.aiSettings.pages.handoff.roundRobinTitle}
          </h2>
          <p className="mt-1 text-size-label text-texto2">
            {ptBR.aiSettings.pages.handoff.roundRobinNote}
          </p>
        </div>
        <ul className="divide-y divide-fio">
          {displayProfiles.map((profile) => {
            const poolIndex = pool.indexOf(profile.id);
            const selected = poolIndex >= 0;
            return (
              <li className="flex items-center gap-3 py-3" key={profile.id}>
                <Toggle
                  aria-label={`${ptBR.aiSettings.pages.handoff.receivesLeads}: ${profile.full_name}`}
                  checked={selected}
                  onCheckedChange={(checked) =>
                    setPool((current) =>
                      checked
                        ? [...current, profile.id]
                        : current.filter((id) => id !== profile.id),
                    )
                  }
                />
                <span className="min-w-0 flex-1 text-size-label text-marinho">
                  {profile.full_name}
                </span>
                <span className="text-meta text-texto2">
                  {ptBR.aiSettings.pages.handoff.receivesLeads}
                </span>
                <Button
                  aria-label={`${ptBR.aiSettings.pages.handoff.moveUp}: ${profile.full_name}`}
                  disabled={!selected || poolIndex === 0}
                  onClick={() => movePoolUser(profile.id, -1)}
                  iconOnly={ChevronUp}
                  type="button"
                  variant="ghost"
                />
                <Button
                  aria-label={`${ptBR.aiSettings.pages.handoff.moveDown}: ${profile.full_name}`}
                  disabled={!selected || poolIndex === pool.length - 1}
                  onClick={() => movePoolUser(profile.id, 1)}
                  iconOnly={ChevronDown}
                  type="button"
                  variant="ghost"
                />
              </li>
            );
          })}
        </ul>
        {pool.length === 0 ? (
          <p className="text-size-label text-alerta" role="status">
            {ptBR.aiSettings.pages.handoff.emptyPool}
          </p>
        ) : null}
      </Card>
      <Card className="space-y-2 border-fio bg-branco p-5">
        <Label htmlFor="ai-handoff-notes">
          {ptBR.aiSettings.pages.handoff.notes}
        </Label>
        <Textarea
          id="ai-handoff-notes"
          maxLength={1000}
          onChange={(event) =>
            setValues((current) => ({
              ...current,
              handoff_notes: event.target.value,
            }))
          }
          placeholder={ptBR.aiSettings.pages.handoff.notesPlaceholder}
          value={values.handoff_notes}
        />
      </Card>
      <AiPageFooter text={updatedLabel} />
    </div>
  );
}
