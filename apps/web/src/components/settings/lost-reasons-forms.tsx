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
  addLostReasonAction,
  deleteLostReasonAction,
  setLostReasonActiveAction,
  updateLostReasonAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import { ptBR } from '@/lib/i18n/pt-BR';

type LostReason = {
  id: string;
  label: string;
  system_kind: string | null;
  recovery_delay_days: number | null;
  active: boolean;
  position: number;
};

function LostReasonRow({ reason }: { reason: LostReason }) {
  const [saveState, saveOnSubmit, savePending] = useFormAction(
    updateLostReasonAction.bind(null, reason.id),
  );
  const [activeState, activeOnSubmit, activePending] = useFormAction(
    setLostReasonActiveAction.bind(null, reason.id),
  );
  const [deleteState, deleteOnSubmit, deletePending] = useFormAction(
    deleteLostReasonAction.bind(null, reason.id),
  );

  return (
    <li className="rounded-card border border-fio bg-branco p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <form
          className="grid flex-1 gap-4 sm:grid-cols-[2fr_1fr_auto]"
          method="post"
          onSubmit={saveOnSubmit}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={`lost-reason-${reason.id}`}>
              {ptBR.settings.lostReasons.label}
            </Label>
            <Input
              defaultValue={reason.label}
              id={`lost-reason-${reason.id}`}
              name="label"
              required
              type="text"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`lost-recovery-${reason.id}`}>
              {ptBR.settings.lostReasons.recoveryDelay}
            </Label>
            <Input
              defaultValue={reason.recovery_delay_days ?? ''}
              id={`lost-recovery-${reason.id}`}
              max={365}
              min={1}
              name="recovery_delay_days"
              type="number"
            />
          </div>
          <Button disabled={savePending} type="submit" variant="secondary">
            {ptBR.settings.lostReasons.save}
          </Button>
        </form>
        {!reason.system_kind ? (
          <div className="flex flex-wrap items-center gap-3">
            <form
              className="flex items-center gap-2"
              method="post"
              onSubmit={activeOnSubmit}
            >
              <Checkbox
                defaultChecked={reason.active}
                id={`lost-active-${reason.id}`}
                name="active"
                value="true"
              />
              <Label htmlFor={`lost-active-${reason.id}`}>
                {ptBR.settings.lostReasons.active}
              </Label>
              <Button
                disabled={activePending}
                size="sm"
                type="submit"
                variant="secondary"
              >
                {ptBR.settings.lostReasons.save}
              </Button>
            </form>
            <form method="post" onSubmit={deleteOnSubmit}>
              <Button
                disabled={deletePending}
                size="sm"
                type="submit"
                className="text-alerta"
                variant="secondary"
              >
                {ptBR.settings.lostReasons.delete}
              </Button>
            </form>
          </div>
        ) : null}
      </div>
      <Tag
        className={
          reason.active
            ? 'mt-3 bg-verde/8 text-verde'
            : 'mt-3 bg-faixa text-texto2'
        }
      >
        {reason.active
          ? ptBR.settings.lostReasons.active
          : ptBR.settings.users.inactive}
      </Tag>
      <div className="mt-2 space-y-1">
        <SettingsActionMessage
          state={saveState}
          successMessage={ptBR.settings.lostReasons.saved}
        />
        <SettingsActionMessage
          state={activeState}
          successMessage={ptBR.settings.lostReasons.saved}
        />
        <SettingsActionMessage
          state={deleteState}
          successMessage={ptBR.settings.lostReasons.deleted}
        />
      </div>
    </li>
  );
}

export function LostReasonsForm({ reasons }: { reasons: LostReason[] }) {
  const [state, onSubmit, pending] = useFormAction(addLostReasonAction, {
    resetOnSuccess: true,
  });

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.lostReasons.title}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.lostReasons.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {reasons.length > 0 ? (
          <ul className="space-y-3">
            {reasons.map((reason) => (
              <LostReasonRow key={JSON.stringify(reason)} reason={reason} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-texto2">
            {ptBR.settings.lostReasons.noReasons}
          </p>
        )}
        <form
          className="grid gap-4 border-t border-fio pt-5 sm:grid-cols-[2fr_1fr_auto]"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-lost-reason">
              {ptBR.settings.lostReasons.label}
            </Label>
            <Input id="new-lost-reason" name="label" required type="text" />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-lost-recovery">
              {ptBR.settings.lostReasons.recoveryDelay}
            </Label>
            <Input
              id="new-lost-recovery"
              max={365}
              min={1}
              name="recovery_delay_days"
              type="number"
            />
          </div>
          <Button disabled={pending} type="submit">
            {ptBR.settings.lostReasons.add}
          </Button>
          <div className="sm:col-span-3">
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.settings.lostReasons.added}
            />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
