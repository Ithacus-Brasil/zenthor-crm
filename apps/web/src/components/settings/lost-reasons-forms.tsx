'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DropdownMenu, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { InlineEditInput } from '@/components/settings/inline-edit-input';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Tag } from '@/components/ui/tag';
import {
  addLostReasonAction,
  deleteLostReasonAction,
  setLostReasonActiveAction,
  updateLostReasonAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import type { FormActionState } from '@/lib/forms';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type LostReason = {
  id: string;
  label: string;
  system_kind: string | null;
  recovery_delay_days: number | null;
  active: boolean;
  position: number;
};

type LostReasonValues = {
  label: string;
  recovery_delay_days: number | null;
};

function LostReasonRow({
  editable,
  reason,
}: {
  editable: boolean;
  reason: LostReason;
}) {
  const router = useRouter();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const valuesRef = useRef<LostReasonValues>({
    label: reason.label,
    recovery_delay_days: reason.recovery_delay_days,
  });
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    valuesRef.current = {
      label: reason.label,
      recovery_delay_days: reason.recovery_delay_days,
    };
  }, [reason.label, reason.recovery_delay_days]);

  function saveValues(
    update: (values: LostReasonValues) => LostReasonValues,
  ): Promise<FormActionState> {
    const save = saveQueueRef.current.then(async () => {
      const values = update(valuesRef.current);
      const formData = new FormData();
      formData.set('label', values.label);
      formData.set(
        'recovery_delay_days',
        values.recovery_delay_days === null
          ? ''
          : String(values.recovery_delay_days),
      );
      const result = await updateLostReasonAction(reason.id, null, formData);
      if (!result?.error && !result?.fieldErrors) {
        valuesRef.current = values;
      }
      return result;
    });
    saveQueueRef.current = save.then(
      () => undefined,
      () => undefined,
    );
    return save;
  }

  function updateActive() {
    const formData = new FormData();
    formData.set('active', String(!reason.active));
    startTransition(async () => {
      const result = await setLostReasonActiveAction(reason.id, null, formData);
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      notify.success(ptBR.settings.inlineEdit.saved);
      router.refresh();
    });
  }

  function deleteReason() {
    startTransition(async () => {
      const result = await deleteLostReasonAction(
        reason.id,
        null,
        new FormData(),
      );
      if (result?.error) {
        notify.error(result.error);
        return;
      }

      setDeleteOpen(false);
      notify.success(ptBR.settings.lostReasons.deleted);
      router.refresh();
    });
  }

  return (
    <>
      <li
        className={`flex min-h-13 items-center gap-4 px-6 py-1 ${
          reason.active ? '' : 'opacity-60'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <InlineEditInput
            className="min-w-0 flex-1"
            disabled={!editable || pending}
            invalidMessage={ptBR.settings.validation.lostReasonRequired}
            label={ptBR.settings.lostReasons.label}
            name="label"
            onSave={(value) =>
              saveValues((values) => ({ ...values, label: value }))
            }
            value={reason.label}
          />
          {reason.system_kind ? (
            <Tag className="shrink-0">{ptBR.settings.pipeline.system}</Tag>
          ) : null}
          {!reason.active ? (
            <Tag className="shrink-0">{ptBR.settings.lostReasons.inactive}</Tag>
          ) : null}
        </div>
        <div className="w-44 shrink-0">
          <InlineEditInput
            className="w-full"
            disabled={!editable || pending}
            invalidMessage={ptBR.settings.validation.recoveryDelayInvalid}
            label={ptBR.settings.lostReasons.recoveryDelay}
            max={365}
            min={1}
            name="recovery_delay_days"
            onSave={(value) =>
              saveValues((values) => ({
                ...values,
                recovery_delay_days: value === '' ? null : Number(value),
              }))
            }
            placeholder={ptBR.settings.lostReasons.recoveryPlaceholder}
            required={false}
            suffix="dias"
            type="number"
            value={reason.recovery_delay_days}
          />
        </div>
        <div className="flex w-8 shrink-0 justify-end">
          {editable ? (
            <DropdownMenu
              label={ptBR.settings.listActions.actionsFor(reason.label)}
              trigger={<MoreHorizontal aria-hidden="true" size={16} />}
              triggerRef={triggerRef}
            >
              {(!reason.system_kind || !reason.active) && (
                <DropdownMenuItem onClick={updateActive}>
                  {reason.active
                    ? ptBR.settings.listActions.deactivate
                    : ptBR.settings.listActions.activate}
                </DropdownMenuItem>
              )}
              {!reason.system_kind ? (
                <DropdownMenuItem
                  destructive
                  onClick={() => setDeleteOpen(true)}
                >
                  {ptBR.settings.listActions.delete}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenu>
          ) : null}
        </div>
      </li>
      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.settings.listActions.delete}
        confirmVariant="destructive-solid"
        onConfirm={deleteReason}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
        returnFocusRef={triggerRef}
        subtitle={`${reason.label} será excluído.`}
        title={ptBR.settings.lostReasons.deleteTitle}
      >
        <p className="text-body text-texto">
          {ptBR.settings.lostReasons.deleteConfirm}
        </p>
      </Modal>
    </>
  );
}

function LostReasonAddRow() {
  const router = useRouter();
  const labelId = useId();
  const recoveryId = useId();
  const labelRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [recoveryDelay, setRecoveryDelay] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) labelRef.current?.focus();
  }, [open]);

  function cancel() {
    setOpen(false);
    setLabel('');
    setRecoveryDelay('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!label.trim() || pending) return;

    const formData = new FormData();
    formData.set('label', label.trim());
    formData.set('recovery_delay_days', recoveryDelay);
    startTransition(async () => {
      try {
        const result = await addLostReasonAction(null, formData);
        const fieldError = Object.values(result?.fieldErrors ?? {})
          .flat()
          .find(Boolean);
        const error = result?.error ?? fieldError;
        if (error) {
          notify.error(error);
          return;
        }

        setLabel('');
        setRecoveryDelay('');
        labelRef.current?.focus();
        notify.success(ptBR.settings.lostReasons.added);
        router.refresh();
      } catch {
        notify.error(ptBR.settings.lostReasons.addError);
      }
    });
  }

  if (!open) {
    return (
      <Button
        iconLeft={Plus}
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="ghost"
      >
        {ptBR.settings.lostReasons.add}
      </Button>
    );
  }

  return (
    <form className="flex min-h-13 items-center gap-4" onSubmit={onSubmit}>
      <div className="flex min-w-0 flex-1 gap-2">
        <label className="sr-only" htmlFor={labelId}>
          {ptBR.settings.lostReasons.label}
        </label>
        <Input
          className="min-w-0 flex-1"
          disabled={pending}
          id={labelId}
          onChange={(event) => setLabel(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          ref={labelRef}
          required
          value={label}
        />
      </div>
      <div className="w-44 shrink-0">
        <label className="sr-only" htmlFor={recoveryId}>
          {ptBR.settings.lostReasons.recoveryDelay}
        </label>
        <Input
          className="w-full"
          disabled={pending}
          id={recoveryId}
          max={365}
          min={1}
          onChange={(event) => setRecoveryDelay(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          placeholder={ptBR.settings.lostReasons.recoveryPlaceholder}
          suffix="dias"
          type="number"
          value={recoveryDelay}
        />
      </div>
      <div className="flex shrink-0 gap-2">
        <Button disabled={pending} size="sm" type="submit">
          {ptBR.settings.listActions.add}
        </Button>
        <Button
          disabled={pending}
          onClick={cancel}
          size="sm"
          type="button"
          variant="ghost"
        >
          {ptBR.settings.listActions.cancel}
        </Button>
      </div>
    </form>
  );
}

export function LostReasonsForm({
  editable = true,
  reasons,
}: {
  editable?: boolean;
  reasons: LostReason[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.lostReasons.title}</CardTitle>
        <CardDescription>
          {ptBR.settings.lostReasons.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex h-10 items-center gap-4 px-6 text-meta font-medium text-texto2">
          <span className="min-w-0 flex-1">
            {ptBR.settings.lostReasons.label}
          </span>
          <span className="w-44 shrink-0">
            {ptBR.settings.lostReasons.recoveryHeader}
          </span>
          <span
            aria-label={ptBR.settings.users.actions}
            className="w-8 shrink-0 text-right"
          >
            ⋯
          </span>
        </div>
        <ul className="divide-y divide-fio border-t border-fio">
          {reasons.map((reason) => (
            <LostReasonRow
              editable={editable}
              key={reason.id}
              reason={reason}
            />
          ))}
          {reasons.length === 0 ? (
            <li className="px-6 py-4 text-body text-texto2">
              {ptBR.settings.lostReasons.noReasons}
            </li>
          ) : null}
        </ul>
        {editable ? (
          <div className="border-t border-fio px-6 py-2">
            <LostReasonAddRow />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
