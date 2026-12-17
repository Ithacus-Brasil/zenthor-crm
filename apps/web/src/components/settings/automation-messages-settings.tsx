'use client';

import { useRouter } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { InfoStrip } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { PageHeader } from '@/components/app/page-header';
import {
  updateAutomationMessageAction,
  updateAutomationsEnabledAction,
  updateFollowUpSettingsAction,
} from '@/app/(app)/ajustes/automation-messages-actions';
import { unknownQuickReplyVariables } from '@/lib/conversations/quick-replies';
import { ptBR } from '@/lib/i18n/pt-BR';

export type AutomationMessageSettingsData = {
  globalEnabled: boolean;
  canEditGlobal: boolean;
  canEditTemplates: boolean;
  storeName: string;
  m5: { enabled: boolean; template: string; at: string };
  m6: { enabled: boolean; template: string; minutesBefore: number };
  m7: { enabled: boolean; template: string; at: string };
  m8: { enabled: boolean; template: string };
  m9: { enabled: boolean; template: string; days: number[] };
  m10: { enabled: boolean; template: string; at: string };
  m11: { enabled: boolean; template: string };
  autoLostDays: number;
};

type MessageCardProps = {
  code: 'M5' | 'M6';
  canEdit: boolean;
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
const m7Times = Array.from({ length: 21 }, (_, index) => {
  const minutes = 8 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

function hasTemplateContent(template: string) {
  return (
    template.replace(/\{(name|model|store_name|time)\}/g, '').trim().length > 0
  );
}

function MessageCard({
  code,
  canEdit,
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
  const actionState = useMemo(
    () => (saved ? { ok: true } : error ? { error } : null),
    [error, saved],
  );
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
      void updateAutomationMessageAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            setError(result.error);
            return;
          }
          setSaved(true);
          router.refresh();
        })
        .catch(() => setError(ptBR.settings.automations.saveError));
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
        <h2 className="text-size-emphasis font-semibold text-marinho">
          {title}
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-size-label font-medium text-marinho">
            {toggleLabel}
          </span>
          <Toggle
            aria-label={toggleLabel}
            checked={enabled}
            disabled={!canEdit || pending}
            onCheckedChange={(checked) => {
              setEnabled(checked);
              setSaved(false);
              setError(null);
            }}
          />
        </div>
      </div>

      <div className="max-w-input-hint space-y-2">
        <SettingsLabel htmlFor={`automation-${code}-timing`}>
          {timingLabel}
        </SettingsLabel>
        <Select
          disabled={!canEdit || pending}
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
          disabled={!canEdit || pending}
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
          <span className="text-meta text-texto2">
            {ptBR.settings.automations.insertVariable}
          </span>
          {variables.map(([variable, label]) => (
            <Button
              className="h-8 px-2 text-size-caption"
              disabled={!canEdit || pending}
              key={variable}
              onClick={() => insertVariable(variable)}
              type="button"
              variant="secondary"
            >
              {label}
            </Button>
          ))}
        </div>
        <p className="text-meta text-texto2">
          {ptBR.settings.automations.timeHint}
        </p>
        <p className="text-meta text-texto2">{template.length}/1000</p>
        {!hasTemplateContent(template) ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateRequired}
          </p>
        ) : null}
        {template.length > 1000 ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateTooLong}
          </p>
        ) : null}
        {unknownVariables.map((variable) => (
          <p
            className="text-size-caption text-alerta"
            key={variable}
            role="alert"
          >
            {ptBR.settings.automations.unknownVariable.replace(
              '{variable}',
              variable,
            )}
          </p>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-size-label font-medium text-marinho">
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
          disabled={!canEdit || !dirty || !validTemplate || pending}
          onClick={save}
          type="button"
        >
          {ptBR.settings.automations.save}
        </Button>
        <SettingsActionMessage
          state={actionState}
          successMessage={ptBR.settings.automations.saved}
        />
      </div>
    </Card>
  );
}

type SuggestedMessageCardProps = {
  code: 'M7' | 'M8' | 'M10' | 'M11';
  enabled: boolean;
  template: string;
  at?: string;
  canEdit: boolean;
  storeName: string;
};

function SuggestedMessageCard({
  code,
  enabled: initialEnabled,
  template: initialTemplate,
  at: initialAt,
  canEdit,
  storeName,
}: SuggestedMessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useState(initialTemplate);
  const [at, setAt] = useState(initialAt ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const unknownVariables = unknownQuickReplyVariables(template);
  const templateVariables =
    code === 'M10' || code === 'M11'
      ? variables.filter(([variable]) => variable !== 'time')
      : variables;
  const hasTiming = code === 'M7' || code === 'M10';
  const title =
    code === 'M7'
      ? ptBR.settings.automations.m7Title
      : code === 'M8'
        ? ptBR.settings.automations.m8Title
        : code === 'M10'
          ? ptBR.settings.automations.m10Title
          : ptBR.settings.automations.m11Title;
  const helper: ReactNode =
    code === 'M7' ? (
      ptBR.settings.automations.m7Info
    ) : code === 'M8' ? (
      ptBR.settings.automations.m8Info
    ) : code === 'M10' ? (
      <>
        {ptBR.settings.automations.m10InfoPrefix}
        <Link
          className="font-semibold underline underline-offset-2"
          href="/ajustes/motivos-de-perda"
        >
          {ptBR.settings.automations.m10InfoLink}
        </Link>
      </>
    ) : (
      ptBR.settings.automations.m11Info
    );
  const dirty =
    enabled !== initialEnabled ||
    template !== initialTemplate ||
    at !== (initialAt ?? '');
  const actionState = useMemo(
    () => (saved ? { ok: true } : error ? { error } : null),
    [error, saved],
  );
  const validTemplate =
    hasTemplateContent(template) &&
    template.length <= 1000 &&
    unknownVariables.length === 0;

  useEffect(() => {
    setEnabled(initialEnabled);
    setTemplate(initialTemplate);
    setAt(initialAt ?? '');
  }, [initialEnabled, initialTemplate, initialAt]);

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
    if (hasTiming) formData.set('at', at);
    setError(null);
    setSaved(false);
    startTransition(() => {
      void updateAutomationMessageAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            setError(result.error);
            return;
          }
          setSaved(true);
          router.refresh();
        })
        .catch(() => setError(ptBR.settings.automations.saveError));
    });
  }

  return (
    <Card className="space-y-5 border-fio bg-branco p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-size-emphasis font-semibold text-marinho">
          {title}
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-size-label font-medium text-marinho">
            {ptBR.settings.automations.activated}
          </span>
          <Toggle
            aria-label={`${ptBR.settings.automations.activated} ${title}`}
            checked={enabled}
            disabled={!canEdit || pending}
            onCheckedChange={(checked) => {
              setEnabled(checked);
              setSaved(false);
              setError(null);
            }}
          />
        </div>
      </div>

      {hasTiming ? (
        <div className="max-w-input-hint space-y-2">
          <SettingsLabel htmlFor={`automation-${code}-timing`}>
            {code === 'M10'
              ? ptBR.settings.automations.m10Timing
              : ptBR.settings.automations.time}
          </SettingsLabel>
          <Select
            disabled={!canEdit || pending}
            onValueChange={(value) => {
              setAt(value);
              setSaved(false);
              setError(null);
            }}
            value={at}
          >
            <SelectTrigger
              aria-label={
                code === 'M10'
                  ? ptBR.settings.automations.m10Timing
                  : ptBR.settings.automations.time
              }
              id={`automation-${code}-timing`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {m7Times.map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="space-y-2">
        <SettingsLabel htmlFor={`automation-${code}-template`}>
          {ptBR.settings.automations.template}
        </SettingsLabel>
        <Textarea
          disabled={!canEdit || pending}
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
          <span className="text-meta text-texto2">
            {ptBR.settings.automations.insertVariable}
          </span>
          {templateVariables.map(([variable, label]) => (
            <Button
              className="h-8 px-2 text-size-caption"
              disabled={!canEdit || pending}
              key={variable}
              onClick={() => insertVariable(variable)}
              type="button"
              variant="secondary"
            >
              {label}
            </Button>
          ))}
        </div>
        <p className="text-meta text-texto2">{template.length}/1000</p>
        {!hasTemplateContent(template) ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateRequired}
          </p>
        ) : null}
        {template.length > 1000 ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateTooLong}
          </p>
        ) : null}
        {unknownVariables.map((variable) => (
          <p
            className="text-size-caption text-alerta"
            key={variable}
            role="alert"
          >
            {ptBR.settings.automations.unknownVariable.replace(
              '{variable}',
              variable,
            )}
          </p>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-size-label font-medium text-marinho">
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

      <InfoStrip>{helper}</InfoStrip>

      {!canEdit ? (
        <p className="text-size-label text-texto2" role="status">
          {ptBR.settings.automations.readOnly}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={!canEdit || !dirty || !validTemplate || pending}
          onClick={save}
          type="button"
        >
          {ptBR.settings.automations.save}
        </Button>
        <SettingsActionMessage
          state={actionState}
          successMessage={ptBR.settings.automations.saved}
        />
      </div>
    </Card>
  );
}

type FollowUpMessageCardProps = {
  canEdit: boolean;
  days: number[];
  enabled: boolean;
  template: string;
  autoLostDays: number;
  storeName: string;
};

function FollowUpMessageCard({
  canEdit,
  days: initialDays,
  enabled: initialEnabled,
  template: initialTemplate,
  autoLostDays: initialAutoLostDays,
  storeName,
}: FollowUpMessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useState(initialTemplate);
  const [days, setDays] = useState<[string, string, string]>([
    String(initialDays[0] ?? 1),
    String(initialDays[1] ?? 3),
    String(initialDays[2] ?? 7),
  ]);
  const [autoLostDays, setAutoLostDays] = useState(String(initialAutoLostDays));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const unknownVariables = unknownQuickReplyVariables(template);
  const numericDays = days.map(Number);
  const validDays =
    numericDays.every(
      (day) => Number.isInteger(day) && day >= 1 && day <= 30,
    ) &&
    numericDays[0]! < numericDays[1]! &&
    numericDays[1]! < numericDays[2]!;
  const numericAutoLostDays = Number(autoLostDays);
  const validAutoLostDays =
    Number.isInteger(numericAutoLostDays) &&
    numericAutoLostDays >= 1 &&
    numericAutoLostDays <= 60;
  const validTemplate =
    hasTemplateContent(template) &&
    template.length <= 1000 &&
    unknownVariables.length === 0;
  const dirty =
    enabled !== initialEnabled ||
    template !== initialTemplate ||
    days.some(
      (day, index) => day !== String(initialDays[index] ?? [1, 3, 7][index]),
    ) ||
    autoLostDays !== String(initialAutoLostDays);
  const actionState = useMemo(
    () => (saved ? { ok: true } : error ? { error } : null),
    [error, saved],
  );

  useEffect(() => {
    setEnabled(initialEnabled);
    setTemplate(initialTemplate);
    setDays([
      String(initialDays[0] ?? 1),
      String(initialDays[1] ?? 3),
      String(initialDays[2] ?? 7),
    ]);
    setAutoLostDays(String(initialAutoLostDays));
  }, [initialEnabled, initialTemplate, initialDays, initialAutoLostDays]);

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
    const messageForm = new FormData();
    messageForm.set('code', 'M9');
    messageForm.set('enabled', String(enabled));
    messageForm.set('template', template);
    days.forEach((day, index) => messageForm.set(`day${index + 1}`, day));
    const settingsForm = new FormData();
    settingsForm.set('autoLostDays', autoLostDays);
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        const messageResult = await updateAutomationMessageAction(messageForm);
        if (messageResult?.error) {
          setError(messageResult.error);
          return;
        }
        const settingsResult = await updateFollowUpSettingsAction(settingsForm);
        if (settingsResult?.error) {
          setError(settingsResult.error);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError(ptBR.settings.automations.saveError);
      }
    });
  }

  return (
    <Card className="space-y-5 border-fio bg-branco p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-size-emphasis font-semibold text-marinho">
          {ptBR.settings.automations.m9Title}
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-size-label font-medium text-marinho">
            {ptBR.settings.automations.activated}
          </span>
          <Toggle
            aria-label={`${ptBR.settings.automations.activated} ${ptBR.settings.automations.m9Title}`}
            checked={enabled}
            disabled={!canEdit || pending}
            onCheckedChange={(checked) => {
              setEnabled(checked);
              setSaved(false);
              setError(null);
            }}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {days.map((day, index) => (
          <div className="space-y-2" key={index}>
            <SettingsLabel htmlFor={`automation-M9-day-${index + 1}`}>
              {ptBR.settings.automations.cadenceDayLabel.replace(
                '{step}',
                String(index + 1),
              )}
            </SettingsLabel>
            <Input
              className="h-9"
              disabled={!canEdit || pending}
              id={`automation-M9-day-${index + 1}`}
              max={30}
              min={1}
              onChange={(event) => {
                setDays(
                  (previous) =>
                    previous.map((value, valueIndex) =>
                      valueIndex === index ? event.target.value : value,
                    ) as [string, string, string],
                );
                setSaved(false);
                setError(null);
              }}
              type="number"
              value={day}
            />
          </div>
        ))}
      </div>
      {!validDays ? (
        <p className="text-size-caption text-alerta" role="alert">
          {ptBR.settings.automations.invalidCadenceDays}
        </p>
      ) : null}

      <div className="max-w-contact-details space-y-2">
        <SettingsLabel htmlFor="automation-auto-lost-days">
          {ptBR.settings.automations.autoLostDays}
        </SettingsLabel>
        <Input
          className="h-9"
          disabled={!canEdit || pending}
          id="automation-auto-lost-days"
          max={60}
          min={1}
          onChange={(event) => {
            setAutoLostDays(event.target.value);
            setSaved(false);
            setError(null);
          }}
          type="number"
          value={autoLostDays}
        />
      </div>
      {!validAutoLostDays ? (
        <p className="text-size-caption text-alerta" role="alert">
          {ptBR.settings.automations.invalidAutoLostDays}
        </p>
      ) : null}

      <div className="space-y-2">
        <SettingsLabel htmlFor="automation-M9-template">
          {ptBR.settings.automations.template}
        </SettingsLabel>
        <Textarea
          disabled={!canEdit || pending}
          id="automation-M9-template"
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
          <span className="text-meta text-texto2">
            {ptBR.settings.automations.insertVariable}
          </span>
          {variables.map(([variable, label]) => (
            <Button
              className="h-8 px-2 text-size-caption"
              disabled={!canEdit || pending}
              key={variable}
              onClick={() => insertVariable(variable)}
              type="button"
              variant="secondary"
            >
              {label}
            </Button>
          ))}
        </div>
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
        {!hasTemplateContent(template) ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateRequired}
          </p>
        ) : null}
        {template.length > 1000 ? (
          <p className="text-size-caption text-alerta" role="alert">
            {ptBR.settings.automations.templateTooLong}
          </p>
        ) : null}
        {unknownVariables.map((variable) => (
          <p
            className="text-size-caption text-alerta"
            key={variable}
            role="alert"
          >
            {ptBR.settings.automations.unknownVariable.replace(
              '{variable}',
              variable,
            )}
          </p>
        ))}
      </div>

      <InfoStrip>{ptBR.settings.automations.m9Info}</InfoStrip>

      {!canEdit ? (
        <p className="text-size-label text-texto2" role="status">
          {ptBR.settings.automations.readOnly}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={
            !canEdit ||
            !dirty ||
            !validDays ||
            !validAutoLostDays ||
            !validTemplate ||
            pending
          }
          onClick={save}
          type="button"
        >
          {ptBR.settings.automations.save}
        </Button>
        <SettingsActionMessage
          state={actionState}
          successMessage={ptBR.settings.automations.saved}
        />
      </div>
    </Card>
  );
}

export function AutomationMessagesSettings({
  globalEnabled: initialGlobalEnabled,
  canEditGlobal,
  canEditTemplates,
  storeName,
  m5,
  m6,
  m7,
  m8,
  m9,
  m10,
  m11,
  autoLostDays,
}: AutomationMessageSettingsData) {
  const router = useRouter();
  const [globalEnabled, setGlobalEnabled] = useState(initialGlobalEnabled);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalSaved, setGlobalSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const globalDirty = globalEnabled !== initialGlobalEnabled;
  const globalActionState = useMemo(
    () =>
      globalSaved ? { ok: true } : globalError ? { error: globalError } : null,
    [globalError, globalSaved],
  );

  useEffect(() => {
    setGlobalEnabled(initialGlobalEnabled);
  }, [initialGlobalEnabled]);

  function saveGlobal() {
    const formData = new FormData();
    formData.set('enabled', String(globalEnabled));
    setGlobalError(null);
    setGlobalSaved(false);
    startTransition(() => {
      void updateAutomationsEnabledAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            setGlobalError(result.error);
            return;
          }
          setGlobalSaved(true);
          router.refresh();
        })
        .catch(() => setGlobalError(ptBR.settings.automations.saveError));
    });
  }

  return (
    <div className="w-full space-y-6">
      <PageHeader
        subtitle={ptBR.settings.automations.description}
        title={ptBR.settings.automations.title}
      />

      <Card className="space-y-4 border-fio bg-branco p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-size-emphasis font-semibold text-marinho">
              {ptBR.settings.automations.globalTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-size-label text-texto2">
              {ptBR.settings.automations.globalDescription}
            </p>
          </div>
          {canEditGlobal ? (
            <div className="flex items-center gap-2">
              <span className="text-size-label font-medium text-marinho">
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
            <p
              className="text-size-label font-semibold text-marinho"
              role="status"
            >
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
              state={globalActionState}
              successMessage={ptBR.settings.automations.saved}
            />
          </div>
        ) : null}
      </Card>

      <MessageCard
        code="M5"
        canEdit={canEditTemplates}
        enabled={m5.enabled}
        storeName={storeName}
        template={m5.template}
        timing={m5.at}
      />
      <MessageCard
        code="M6"
        canEdit={canEditTemplates}
        enabled={m6.enabled}
        storeName={storeName}
        template={m6.template}
        timing={m6.minutesBefore}
      />
      <section aria-labelledby="suggested-automation-messages">
        <h2
          className="mb-4 text-size-emphasis font-semibold text-marinho"
          id="suggested-automation-messages"
        >
          {ptBR.settings.automations.suggestedTitle}
        </h2>
        <div className="space-y-5">
          <SuggestedMessageCard
            at={m7.at}
            canEdit={canEditTemplates}
            code="M7"
            enabled={m7.enabled}
            storeName={storeName}
            template={m7.template}
          />
          <SuggestedMessageCard
            canEdit={canEditTemplates}
            code="M8"
            enabled={m8.enabled}
            storeName={storeName}
            template={m8.template}
          />
          <FollowUpMessageCard
            autoLostDays={autoLostDays}
            canEdit={canEditTemplates}
            days={m9.days}
            enabled={m9.enabled}
            storeName={storeName}
            template={m9.template}
          />
          <SuggestedMessageCard
            at={m10.at}
            canEdit={canEditTemplates}
            code="M10"
            enabled={m10.enabled}
            storeName={storeName}
            template={m10.template}
          />
          <SuggestedMessageCard
            canEdit={canEditTemplates}
            code="M11"
            enabled={m11.enabled}
            storeName={storeName}
            template={m11.template}
          />
        </div>
      </section>
    </div>
  );
}
