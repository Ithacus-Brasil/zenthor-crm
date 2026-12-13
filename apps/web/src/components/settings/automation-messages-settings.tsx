'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { InfoStrip } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { QuickReplyPreview } from '@/components/quick-reply-preview';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { SettingsLabel } from '@/components/settings/settings-label';
import { SettingsPageHeader } from '@/components/settings/settings-page-header';
import {
  updateAutomationMessageAction,
  updateAutomationsEnabledAction,
} from '@/app/(app)/ajustes/automation-messages-actions';
import { unknownQuickReplyVariables } from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';

export type AutomationMessageSettingsData = {
  globalEnabled: boolean;
  canEditGlobal: boolean;
  storeName: string;
  m5: { enabled: boolean; template: string; at: string };
  m6: { enabled: boolean; template: string; minutesBefore: number };
};

type MessageCardProps = {
  code: 'M5' | 'M6';
  enabled: boolean;
  template: string;
  timing: string | number;
  storeName: string;
};

const variables = [
  ['name', ptBR.settings.automations.name],
  ['model', ptBR.settings.automations.model],
  ['store_name', ptBR.settings.automations.storeName],
  ['time', ptBR.settings.automations.visitTime],
] as const;

const m5Times = Array.from({ length: 13 }, (_, index) => {
  const minutes = 6 * 60 + index * 30;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
});

const m6Times = [15, 30, 45, 60, 90, 120];

function hasTemplateContent(template: string) {
  return (
    template.replace(/\{(name|model|store_name|time)\}/g, '').trim().length > 0
  );
}

function MessageCard({
  code,
  enabled: initialEnabled,
  template: initialTemplate,
  timing: initialTiming,
  storeName,
}: MessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useState(initialTemplate);
  const [timing, setTiming] = useState(String(initialTiming));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const unknownVariables = unknownQuickReplyVariables(template);
  const isM5 = code === 'M5';
  const dirty =
    enabled !== initialEnabled ||
    template !== initialTemplate ||
    timing !== String(initialTiming);
  const title = isM5
    ? ptBR.settings.automations.m5Title
    : ptBR.settings.automations.m6Title;
  const toggleLabel = isM5
    ? ptBR.settings.automations.activated
    : ptBR.settings.automations.m6Default;

  useEffect(() => {
    setEnabled(initialEnabled);
    setTemplate(initialTemplate);
    setTiming(String(initialTiming));
  }, [initialEnabled, initialTemplate, initialTiming]);

  function insertVariable(variable: (typeof variables)[number][0]) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? template.length;
    const end = textarea?.selectionEnd ?? start;
    const token = `{${variable}}`;
    setTemplate(`${template.slice(0, start)}${token}${template.slice(end)}`);
    setSaved(false);
    setError(null);
    requestAnimationFrame(() => {
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function save() {
    const formData = new FormData();
    formData.set('code', code);
    formData.set('enabled', String(enabled));
    formData.set('template', template);
    formData.set(isM5 ? 'at' : 'minutesBefore', timing);
    setError(null);
    setSaved(false);
    startTransition(() => {
      void updateAutomationMessageAction(formData).then((result) => {
        if (!result) return;
        if (result.error) {
          setError(result.error);
          return;
        }
        setSaved(true);
        router.refresh();
      });
    });
  }

  const timingLabel = isM5
    ? ptBR.settings.automations.time
    : ptBR.settings.automations.leadTime;
  const validTemplate =
    hasTemplateContent(template) &&
    template.length <= 1000 &&
    unknownVariables.length === 0;

  return (
    <Card className="space-y-5 border-fio bg-branco p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-marinho">{title}</h2>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-marinho">
            {toggleLabel}
          </span>
          <Toggle
            aria-label={toggleLabel}
            checked={enabled}
            onCheckedChange={(checked) => {
              setEnabled(checked);
              setSaved(false);
              setError(null);
            }}
          />
        </div>
      </div>

      <div className="max-w-[260px] space-y-2">
        <SettingsLabel htmlFor={`automation-${code}-timing`}>
          {timingLabel}
        </SettingsLabel>
        <Select
          onValueChange={(value) => {
            setTiming(value);
            setSaved(false);
            setError(null);
          }}
          value={timing}
        >
          <SelectTrigger
            aria-label={timingLabel}
            id={`automation-${code}-timing`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(isM5 ? m5Times : m6Times.map(String)).map((value) => (
              <SelectItem key={value} value={value}>
                {isM5 ? value : `${value} min`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <SettingsLabel htmlFor={`automation-${code}-template`}>
          {ptBR.settings.automations.template}
        </SettingsLabel>
        <Textarea
          id={`automation-${code}-template`}
          maxLength={1000}
          onChange={(event) => {
            setTemplate(event.target.value);
            setSaved(false);
            setError(null);
          }}
          ref={textareaRef}
          rows={4}
          value={template}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-texto2">
            {ptBR.settings.automations.insertVariable}
          </span>
          {variables.map(([variable, label]) => (
            <Button
              className="h-7 px-2 text-[11px]"
              key={variable}
              onClick={() => insertVariable(variable)}
              type="button"
              variant="outline"
            >
              {label}
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-texto2">
          {ptBR.settings.automations.timeHint}
        </p>
        <p className="text-[11px] text-texto2">{template.length}/1000</p>
        {!hasTemplateContent(template) ? (
          <p className="text-[12px] text-alerta" role="alert">
            {ptBR.settings.automations.templateRequired}
          </p>
        ) : null}
        {template.length > 1000 ? (
          <p className="text-[12px] text-alerta" role="alert">
            {ptBR.settings.automations.templateTooLong}
          </p>
        ) : null}
        {unknownVariables.map((variable) => (
          <p className="text-[12px] text-alerta" key={variable} role="alert">
            {ptBR.settings.automations.unknownVariable.replace(
              '{variable}',
              variable,
            )}
          </p>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium text-marinho">
          {ptBR.settings.automations.preview}
        </p>
        <div className="rounded-control bg-fundo p-3">
          <QuickReplyPreview
            body={template}
            context={{
              contactName: 'Diego',
              model: 'ZTX Pro',
              storeName,
              time: '10h',
            }}
          />
        </div>
      </div>

      <InfoStrip>
        {isM5
          ? ptBR.settings.automations.m5Info
          : ptBR.settings.automations.m6Info}
      </InfoStrip>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={!dirty || !validTemplate || pending}
          onClick={save}
          type="button"
        >
          {ptBR.settings.automations.save}
        </Button>
        <SettingsActionMessage
          state={saved ? { ok: true } : error ? { error } : null}
          successMessage={ptBR.settings.automations.saved}
        />
      </div>
    </Card>
  );
}

export function AutomationMessagesSettings({
  globalEnabled: initialGlobalEnabled,
  canEditGlobal,
  storeName,
  m5,
  m6,
}: AutomationMessageSettingsData) {
  const router = useRouter();
  const [globalEnabled, setGlobalEnabled] = useState(initialGlobalEnabled);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalSaved, setGlobalSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const globalDirty = globalEnabled !== initialGlobalEnabled;

  useEffect(() => {
    setGlobalEnabled(initialGlobalEnabled);
  }, [initialGlobalEnabled]);

  function saveGlobal() {
    const formData = new FormData();
    formData.set('enabled', String(globalEnabled));
    setGlobalError(null);
    setGlobalSaved(false);
    startTransition(() => {
      void updateAutomationsEnabledAction(formData).then((result) => {
        if (!result) return;
        if (result.error) {
          setGlobalError(result.error);
          return;
        }
        setGlobalSaved(true);
        router.refresh();
      });
    });
  }

  return (
    <div className="w-full space-y-6">
      <SettingsPageHeader
        description={ptBR.settings.automations.description}
        title={ptBR.settings.automations.title}
      />

      <Card className="space-y-4 border-fio bg-branco p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold text-marinho">
              {ptBR.settings.automations.globalTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-[13px] text-texto2">
              {ptBR.settings.automations.globalDescription}
            </p>
          </div>
          {canEditGlobal ? (
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-marinho">
                {ptBR.settings.automations.globalSwitch}
              </span>
              <Toggle
                aria-label={ptBR.settings.automations.globalSwitch}
                checked={globalEnabled}
                onCheckedChange={(checked) => {
                  setGlobalEnabled(checked);
                  setGlobalSaved(false);
                  setGlobalError(null);
                }}
              />
            </div>
          ) : (
            <p className="text-[13px] font-semibold text-marinho" role="status">
              {globalEnabled
                ? ptBR.settings.automations.enabled
                : ptBR.settings.automations.disabled}
            </p>
          )}
        </div>
        {canEditGlobal ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={!globalDirty || pending}
              onClick={saveGlobal}
              type="button"
            >
              {ptBR.settings.automations.save}
            </Button>
            <SettingsActionMessage
              state={
                globalSaved
                  ? { ok: true }
                  : globalError
                    ? { error: globalError }
                    : null
              }
              successMessage={ptBR.settings.automations.saved}
            />
          </div>
        ) : null}
      </Card>

      <MessageCard
        code="M5"
        enabled={m5.enabled}
        storeName={storeName}
        template={m5.template}
        timing={m5.at}
      />
      <MessageCard
        code="M6"
        enabled={m6.enabled}
        storeName={storeName}
        template={m6.template}
        timing={m6.minutesBefore}
      />
    </div>
  );
}
