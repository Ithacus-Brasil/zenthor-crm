'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  setRoundRobinPoolAction,
  updateAiSettingsAction,
} from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { QuickReplyPreview } from '@/components/quick-reply-preview';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import type { AiProfileRow, AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type AiHandoffFormProps = {
  settings: AiSettingsRow;
  profiles: AiProfileRow[];
  updatedLabel: string;
};

const handoffTriggers = [
  ['handoff_on_qualified', ptBR.aiSettings.pages.handoff.qualified],
  ['handoff_on_human_request', ptBR.aiSettings.pages.handoff.humanRequest],
  ['handoff_on_visit_scheduled', ptBR.aiSettings.pages.handoff.visitScheduled],
  [
    'handoff_on_discount_request',
    ptBR.aiSettings.pages.handoff.discountRequest,
  ],
  ['handoff_on_price_question', ptBR.aiSettings.pages.handoff.priceQuestion],
] as const;

const messageVariables = [
  ['{name}', 'Paulo'],
  ['{seller_name}', 'Eduardo'],
  ['{store_name}', 'Z-Thor'],
] as const;

export function AiHandoffForm({
  settings,
  profiles,
  updatedLabel,
}: AiHandoffFormProps) {
  const router = useRouter();
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const initialSettings = {
    handoff_on_qualified: settings.handoff_on_qualified,
    handoff_on_human_request: settings.handoff_on_human_request,
    handoff_on_visit_scheduled: settings.handoff_on_visit_scheduled,
    handoff_on_discount_request: settings.handoff_on_discount_request,
    handoff_on_price_question: settings.handoff_on_price_question,
    handoff_message: settings.handoff_message,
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

  function changeMessageVariable(token: string) {
    const textarea = messageRef.current;
    const start = textarea?.selectionStart ?? values.handoff_message.length;
    const end = textarea?.selectionEnd ?? values.handoff_message.length;
    const next = `${values.handoff_message.slice(0, start)}${token}${values.handoff_message.slice(end)}`;
    setValues((current) => ({ ...current, handoff_message: next }));
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + token.length, start + token.length);
    });
  }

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
  const preview = values.handoff_message.replaceAll('{seller_name}', 'Eduardo');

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
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          {ptBR.aiSettings.pages.handoff.messageTitle}
        </h2>
        <div className="space-y-2">
          <Label htmlFor="ai-handoff-message">
            {ptBR.aiSettings.pages.handoff.messageLabel}
          </Label>
          <Textarea
            id="ai-handoff-message"
            maxLength={500}
            onChange={(event) =>
              setValues((current) => ({
                ...current,
                handoff_message: event.target.value,
              }))
            }
            ref={messageRef}
            value={values.handoff_message}
          />
        </div>
        <div className="space-y-2">
          <p className="text-meta font-medium text-texto2">
            {ptBR.aiSettings.pages.handoff.variables}
          </p>
          <div className="flex flex-wrap gap-2">
            {messageVariables.map(([token]) => (
              <Button
                key={token}
                onClick={() => changeMessageVariable(token)}
                size="sm"
                type="button"
                variant="secondary"
              >
                {token}
              </Button>
            ))}
          </div>
        </div>
        <div className="rounded-control bg-fundo p-4">
          <p className="mb-2 text-meta font-medium text-texto2">
            {ptBR.aiSettings.pages.handoff.preview}
          </p>
          <QuickReplyPreview
            body={preview}
            context={{
              contactName: 'Paulo',
              storeName: 'Z-Thor',
            }}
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
