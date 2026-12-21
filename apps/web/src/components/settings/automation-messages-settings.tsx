'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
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
  AutomationImagesField,
  type AutomationImage,
  type AutomationMessageImageCode,
} from '@/components/settings/automation-images-field';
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
  automationImages: Record<AutomationMessageImageCode, AutomationImage[]>;
  storeName: string;
  m5: { enabled: boolean; template: string; at: string };
  m7: { enabled: boolean; template: string; at: string };
  m8: { enabled: boolean; template: string };
  m9: {
    enabled: boolean;
    template: string;
    days: number[];
    aiWritten: boolean;
  };
  m10: { enabled: boolean; template: string; at: string };
  m11: { enabled: boolean; template: string };
  autoLostDays: number;
};

type MessageCardProps = {
  code: 'M5';
  canEdit: boolean;
  images: readonly AutomationImage[];
  enabled: boolean;
  template: string;
  timing: string;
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

const m7Times = Array.from({ length: 21 }, (_, index) => {
  const minutes = 8 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

function hasTemplateContent(template: string) {
  return (
    template.replace(/\{(name|model|store_name|time)\}/g, '').trim().length > 0
  );
}

const AUTOSAVE_DELAY_MS = 800;

/**
 * Local draft of a server value. When the server value changes (after a save
 * and router.refresh), the draft follows it only if the user has not typed
 * since, so text written while a save was in flight is never thrown away.
 */
function useDraft<T>(initial: T, key: string) {
  const [value, setValue] = useState(initial);
  const previous = useRef({ key, value: initial });

  useEffect(() => {
    const before = previous.current;
    previous.current = { key, value: initial };
    if (before.key === key) return;
    setValue((current) =>
      JSON.stringify(current) === before.key ? initial : current,
    );
    // `key` is the serialized `initial`, so it is the only dependency needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [value, setValue] as const;
}

/**
 * Saves a valid draft a moment after the user stops editing (or right away on
 * blur). Each draft is sent once: a failed save is retried only after the
 * next change, so an error never turns into a loop.
 */
function useAutosave({
  canSave,
  draftKey,
  dirty,
  valid,
  pending,
  onSave,
}: {
  canSave: boolean;
  draftKey: string;
  dirty: boolean;
  valid: boolean;
  pending: boolean;
  onSave: () => void;
}) {
  const attemptedKey = useRef<string | null>(null);
  const saveRef = useRef(onSave);
  const ready = canSave && dirty && valid && !pending;

  useEffect(() => {
    saveRef.current = onSave;
  });

  const flush = useCallback(() => {
    if (!ready || attemptedKey.current === draftKey) return;
    attemptedKey.current = draftKey;
    saveRef.current();
  }, [draftKey, ready]);

  useEffect(() => {
    if (!ready || attemptedKey.current === draftKey) return;
    const timer = window.setTimeout(flush, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draftKey, flush, ready]);

  return flush;
}

function AutosaveStatus({
  canEdit,
  dirty,
  error,
  pending,
  saved,
  valid,
}: {
  canEdit: boolean;
  dirty: boolean;
  error: string | null;
  pending: boolean;
  saved: boolean;
  valid: boolean;
}) {
  const errorState = useMemo(() => (error ? { error } : null), [error]);
  if (!canEdit) return null;
  const text = pending
    ? ptBR.settings.automations.saving
    : error
      ? error
      : dirty && !valid
        ? ptBR.settings.automations.notSavedInvalid
        : saved
          ? ptBR.settings.automations.saved
          : ptBR.settings.automations.autosaveHint;
  return (
    <>
      <p
        aria-live="polite"
        className={
          error || (dirty && !valid)
            ? 'text-size-caption text-alerta'
            : 'text-size-caption text-texto2'
        }
        role="status"
      >
        {text}
      </p>
      <SettingsActionMessage state={errorState} successMessage="" />
    </>
  );
}

function MessageCard({
  code,
  canEdit,
  images,
  enabled: initialEnabled,
  template: initialTemplate,
  timing: initialTiming,
  storeName,
}: MessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useDraft(
    initialTemplate,
    JSON.stringify(initialTemplate),
  );
  const [timing, setTiming] = useDraft(
    String(initialTiming),
    JSON.stringify(String(initialTiming)),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const unknownVariables = unknownQuickReplyVariables(template);
  const dirty =
    template !== initialTemplate || timing !== String(initialTiming);
  const title = ptBR.settings.automations.m5Title;

  useEffect(() => {
    setEnabled(initialEnabled);
  }, [initialEnabled]);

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

  function save(toggleTo?: boolean) {
    const toggling = toggleTo !== undefined;
    const formData = new FormData();
    formData.set('code', code);
    formData.set('enabled', String(toggling ? toggleTo : enabled));
    // A switch saves on its own, with the saved text and time, so a
    // half-written draft is never stored by accident.
    formData.set('template', toggling ? initialTemplate : template);
    formData.set('at', toggling ? String(initialTiming) : timing);
    setError(null);
    setSaved(false);
    startTransition(() => {
      void updateAutomationMessageAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            if (toggling) setEnabled(!toggleTo);
            setError(result.error);
            return;
          }
          setSaved(true);
          router.refresh();
        })
        .catch(() => {
          if (toggling) setEnabled(!toggleTo);
          setError(ptBR.settings.automations.saveError);
        });
    });
  }

  const timingLabel = ptBR.settings.automations.time;
  const validTemplate =
    hasTemplateContent(template) &&
    template.length <= 1000 &&
    unknownVariables.length === 0;
  const flush = useAutosave({
    canSave: canEdit,
    draftKey: JSON.stringify([template, timing]),
    dirty,
    valid: validTemplate,
    pending,
    onSave: () => save(),
  });

  return (
    <Card className="space-y-5 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-size-emphasis font-semibold text-marinho">
          {title}
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-size-label font-medium text-marinho">
            {ptBR.settings.automations.activated}
          </span>
          <Toggle
            aria-label={ptBR.settings.automations.activated}
            checked={enabled}
            disabled={!canEdit || pending}
            onCheckedChange={(checked) => {
              setEnabled(checked);
              save(checked);
            }}
          />
        </div>
      </div>

      <div className="max-w-input-hint space-y-2">
        <SettingsLabel htmlFor={`automation-${code}-timing`}>
          {timingLabel}
        </SettingsLabel>
        <Select
          disabled={!canEdit}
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
            {m5Times.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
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
          disabled={!canEdit}
          id={`automation-${code}-template`}
          maxLength={1000}
          onBlur={flush}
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
              size="sm"
              disabled={!canEdit}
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

      <InfoStrip>{ptBR.settings.automations.m5Info}</InfoStrip>

      <AutomationImagesField canEdit={canEdit} code={code} images={images} />

      <AutosaveStatus
        canEdit={canEdit}
        dirty={dirty}
        error={error}
        pending={pending}
        saved={saved}
        valid={validTemplate}
      />
    </Card>
  );
}

type SuggestedMessageCardProps = {
  code: 'M7' | 'M8' | 'M10' | 'M11';
  enabled: boolean;
  template: string;
  at?: string;
  canEdit: boolean;
  images: readonly AutomationImage[];
  storeName: string;
};

function SuggestedMessageCard({
  code,
  enabled: initialEnabled,
  template: initialTemplate,
  at: initialAt,
  canEdit,
  images,
  storeName,
}: SuggestedMessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useDraft(
    initialTemplate,
    JSON.stringify(initialTemplate),
  );
  const [at, setAt] = useDraft(
    initialAt ?? '',
    JSON.stringify(initialAt ?? ''),
  );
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
  const dirty = template !== initialTemplate || at !== (initialAt ?? '');
  const validTemplate =
    hasTemplateContent(template) &&
    template.length <= 1000 &&
    unknownVariables.length === 0;
  const flush = useAutosave({
    canSave: canEdit,
    draftKey: JSON.stringify([template, at]),
    dirty,
    valid: validTemplate,
    pending,
    onSave: () => save(),
  });

  useEffect(() => {
    setEnabled(initialEnabled);
  }, [initialEnabled]);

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

  function save(toggleTo?: boolean) {
    const toggling = toggleTo !== undefined;
    const formData = new FormData();
    formData.set('code', code);
    formData.set('enabled', String(toggling ? toggleTo : enabled));
    formData.set('template', toggling ? initialTemplate : template);
    if (hasTiming) formData.set('at', toggling ? (initialAt ?? '') : at);
    setError(null);
    setSaved(false);
    startTransition(() => {
      void updateAutomationMessageAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            if (toggling) setEnabled(!toggleTo);
            setError(result.error);
            return;
          }
          setSaved(true);
          router.refresh();
        })
        .catch(() => {
          if (toggling) setEnabled(!toggleTo);
          setError(ptBR.settings.automations.saveError);
        });
    });
  }

  return (
    <Card className="space-y-5 px-6 py-5">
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
              save(checked);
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
            disabled={!canEdit}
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
          disabled={!canEdit}
          id={`automation-${code}-template`}
          maxLength={1000}
          onBlur={flush}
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
              size="sm"
              disabled={!canEdit}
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

      <AutomationImagesField canEdit={canEdit} code={code} images={images} />

      {!canEdit ? (
        <p className="text-size-label text-texto2" role="status">
          {ptBR.settings.automations.readOnly}
        </p>
      ) : null}
      <AutosaveStatus
        canEdit={canEdit}
        dirty={dirty}
        error={error}
        pending={pending}
        saved={saved}
        valid={validTemplate}
      />
    </Card>
  );
}

type FollowUpMessageCardProps = {
  canEdit: boolean;
  images: readonly AutomationImage[];
  days: number[];
  enabled: boolean;
  template: string;
  aiWritten: boolean;
  autoLostDays: number;
  storeName: string;
};

function FollowUpMessageCard({
  canEdit,
  images,
  days: initialDays,
  enabled: initialEnabled,
  template: initialTemplate,
  aiWritten: initialAiWritten,
  autoLostDays: initialAutoLostDays,
  storeName,
}: FollowUpMessageCardProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [enabled, setEnabled] = useState(initialEnabled);
  const [template, setTemplate] = useDraft(
    initialTemplate,
    JSON.stringify(initialTemplate),
  );
  const initialDayValues: [string, string, string] = [
    String(initialDays[0] ?? 1),
    String(initialDays[1] ?? 3),
    String(initialDays[2] ?? 7),
  ];
  const [days, setDays] = useDraft<[string, string, string]>(
    initialDayValues,
    JSON.stringify(initialDayValues),
  );
  const [autoLostDays, setAutoLostDays] = useDraft(
    String(initialAutoLostDays),
    JSON.stringify(String(initialAutoLostDays)),
  );
  const [aiWritten, setAiWritten] = useState(initialAiWritten);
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
    template !== initialTemplate ||
    days.some(
      (day, index) => day !== String(initialDays[index] ?? [1, 3, 7][index]),
    ) ||
    autoLostDays !== String(initialAutoLostDays);
  const flush = useAutosave({
    canSave: canEdit,
    draftKey: JSON.stringify([template, days, autoLostDays]),
    dirty,
    valid: validDays && validAutoLostDays && validTemplate,
    pending,
    onSave: () => save(),
  });

  useEffect(() => {
    setEnabled(initialEnabled);
  }, [initialEnabled]);

  useEffect(() => {
    setAiWritten(initialAiWritten);
  }, [initialAiWritten]);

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

  function save(toggle?: { enabled?: boolean; aiWritten?: boolean }) {
    const toggling = toggle !== undefined;
    const revertToggle = () => {
      if (toggle?.enabled !== undefined) setEnabled(!toggle.enabled);
      if (toggle?.aiWritten !== undefined) setAiWritten(!toggle.aiWritten);
    };
    const messageForm = new FormData();
    messageForm.set('code', 'M9');
    messageForm.set('enabled', String(toggle?.enabled ?? enabled));
    messageForm.set('template', toggling ? initialTemplate : template);
    messageForm.set('aiWritten', String(toggle?.aiWritten ?? initialAiWritten));
    const savedDays = [1, 3, 7].map((fallback, index) =>
      String(initialDays[index] ?? fallback),
    );
    (toggling ? savedDays : days).forEach((day, index) =>
      messageForm.set(`day${index + 1}`, day),
    );
    const settingsForm = new FormData();
    settingsForm.set('autoLostDays', autoLostDays);
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        const messageResult = await updateAutomationMessageAction(messageForm);
        if (messageResult?.error) {
          revertToggle();
          setError(messageResult.error);
          return;
        }
        if (!toggling) {
          const settingsResult =
            await updateFollowUpSettingsAction(settingsForm);
          if (settingsResult?.error) {
            setError(settingsResult.error);
            return;
          }
        }
        setSaved(true);
        router.refresh();
      } catch {
        revertToggle();
        setError(ptBR.settings.automations.saveError);
      }
    });
  }

  return (
    <Card className="space-y-5 px-6 py-5">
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
              save({ enabled: checked });
            }}
          />
        </div>
      </div>

      <div className="flex items-start gap-3">
        <Toggle
          aria-label={ptBR.settings.automations.aiWrittenLabel}
          checked={aiWritten}
          disabled={!canEdit || pending}
          onCheckedChange={(checked) => {
            setAiWritten(checked);
            save({ aiWritten: checked });
          }}
        />
        <div className="space-y-1">
          <p className="text-size-label font-medium text-marinho">
            {ptBR.settings.automations.aiWrittenLabel}
          </p>
          <p className="text-size-caption text-texto2">
            {ptBR.settings.automations.aiWrittenHelper}
          </p>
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
              disabled={!canEdit}
              onBlur={flush}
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

      <div className="max-w-detail-panel space-y-2">
        <SettingsLabel htmlFor="automation-auto-lost-days">
          {ptBR.settings.automations.autoLostDays}
        </SettingsLabel>
        <Input
          disabled={!canEdit}
          onBlur={flush}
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
          disabled={!canEdit}
          id="automation-M9-template"
          maxLength={1000}
          onBlur={flush}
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
              size="sm"
              disabled={!canEdit}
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

      <AutomationImagesField canEdit={canEdit} code="M9" images={images} />

      {!canEdit ? (
        <p className="text-size-label text-texto2" role="status">
          {ptBR.settings.automations.readOnly}
        </p>
      ) : null}
      <AutosaveStatus
        canEdit={canEdit}
        dirty={dirty}
        error={error}
        pending={pending}
        saved={saved}
        valid={validDays && validAutoLostDays && validTemplate}
      />
    </Card>
  );
}

export function AutomationMessagesSettings({
  globalEnabled: initialGlobalEnabled,
  canEditGlobal,
  canEditTemplates,
  automationImages,
  storeName,
  m5,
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
  const globalActionState = useMemo(
    () =>
      globalSaved ? { ok: true } : globalError ? { error: globalError } : null,
    [globalError, globalSaved],
  );

  useEffect(() => {
    setGlobalEnabled(initialGlobalEnabled);
  }, [initialGlobalEnabled]);

  function saveGlobal(nextEnabled: boolean) {
    const formData = new FormData();
    formData.set('enabled', String(nextEnabled));
    setGlobalError(null);
    setGlobalSaved(false);
    startTransition(() => {
      void updateAutomationsEnabledAction(formData)
        .then((result) => {
          if (!result) return;
          if (result.error) {
            setGlobalEnabled(!nextEnabled);
            setGlobalError(result.error);
            return;
          }
          setGlobalSaved(true);
          router.refresh();
        })
        .catch(() => {
          setGlobalEnabled(!nextEnabled);
          setGlobalError(ptBR.settings.automations.saveError);
        });
    });
  }

  return (
    <div className="w-full space-y-4">
      <PageHeader
        className="mb-4"
        subtitle={ptBR.settings.automations.description}
        title={ptBR.settings.automations.title}
      />

      <Card className="space-y-4 px-6 py-5">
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
                disabled={pending}
                onCheckedChange={(checked) => {
                  setGlobalEnabled(checked);
                  saveGlobal(checked);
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
        images={automationImages.M5}
        enabled={m5.enabled}
        storeName={storeName}
        template={m5.template}
        timing={m5.at}
      />
      <section aria-labelledby="suggested-automation-messages">
        <h2
          className="mb-4 text-size-emphasis font-semibold text-marinho"
          id="suggested-automation-messages"
        >
          {ptBR.settings.automations.suggestedTitle}
        </h2>
        <div className="space-y-4">
          <SuggestedMessageCard
            at={m7.at}
            canEdit={canEditTemplates}
            code="M7"
            enabled={m7.enabled}
            images={automationImages.M7}
            storeName={storeName}
            template={m7.template}
          />
          <SuggestedMessageCard
            canEdit={canEditTemplates}
            code="M8"
            enabled={m8.enabled}
            images={automationImages.M8}
            storeName={storeName}
            template={m8.template}
          />
          <FollowUpMessageCard
            autoLostDays={autoLostDays}
            aiWritten={m9.aiWritten}
            canEdit={canEditTemplates}
            days={m9.days}
            enabled={m9.enabled}
            images={automationImages.M9}
            storeName={storeName}
            template={m9.template}
          />
          <SuggestedMessageCard
            at={m10.at}
            canEdit={canEditTemplates}
            code="M10"
            enabled={m10.enabled}
            images={automationImages.M10}
            storeName={storeName}
            template={m10.template}
          />
          <SuggestedMessageCard
            canEdit={canEditTemplates}
            code="M11"
            enabled={m11.enabled}
            images={automationImages.M11}
            storeName={storeName}
            template={m11.template}
          />
        </div>
      </section>
    </div>
  );
}
