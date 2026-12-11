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
  addLostReasonAction,
  deleteLostReasonAction,
  setLostReasonActiveAction,
  updateLostReasonAction,
} from '@/app/(app)/configuracoes/pipeline-actions';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useSettingsFormAction } from '@/components/settings/use-settings-form-action';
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
  const [saveState, saveOnSubmit, savePending] = useSettingsFormAction(
    updateLostReasonAction.bind(null, reason.id),
  );
  const [activeState, activeOnSubmit, activePending] =
    useSettingsFormAction(
      setLostReasonActiveAction.bind(null, reason.id),
    );
  const [deleteState, deleteOnSubmit, deletePending] =
    useSettingsFormAction(deleteLostReasonAction.bind(null, reason.id));

  return (
    <li className="rounded-lg border border-neutral-200 bg-white p-4">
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
          <Button disabled={savePending} type="submit" variant="outline">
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
                variant="outline"
              >
                {ptBR.settings.lostReasons.save}
              </Button>
            </form>
            <form method="post" onSubmit={deleteOnSubmit}>
              <Button
                disabled={deletePending}
                size="sm"
                type="submit"
                variant="destructive"
              >
                {ptBR.settings.lostReasons.delete}
              </Button>
            </form>
          </div>
        ) : null}
      </div>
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
  const [state, onSubmit, pending] =
    useSettingsFormAction(addLostReasonAction);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.lostReasons.title}</CardTitle>
        <CardDescription>
          {ptBR.settings.lostReasons.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {reasons.length > 0 ? (
          <ul className="space-y-3">
            {reasons.map((reason) => (
              <LostReasonRow
                key={JSON.stringify(reason)}
                reason={reason}
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-600">
            {ptBR.settings.lostReasons.noReasons}
          </p>
        )}
        <form
          className="grid gap-4 border-t border-neutral-200 pt-5 sm:grid-cols-[2fr_1fr_auto]"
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
