'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ptBR } from '@/lib/i18n/pt-BR';
import { saveMonthlyTargetAction } from '@/app/(app)/painel/target-actions';

type MonthlyTargetDialogProps = {
  month: string;
  monthLabel: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  revenueTarget: number | null;
  salesTarget: number | null;
};

function formatRevenueTarget(value: number | null) {
  return value === null
    ? ''
    : new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value);
}

export function MonthlyTargetDialog({
  month,
  monthLabel,
  onOpenChange,
  open,
  revenueTarget,
  salesTarget,
}: MonthlyTargetDialogProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) setError(null);
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      const result = await saveMonthlyTargetAction(
        new FormData(event.currentTarget),
      );
      if ('error' in result) {
        setError(result.error);
        return;
      }

      handleOpenChange(false);
      router.refresh();
    } catch {
      setError(ptBR.dashboard.targetDialog.saveError);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{ptBR.dashboard.targetDialog.title}</DialogTitle>
          <DialogDescription>
            {ptBR.dashboard.targetDialog.description}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          key={`${month}:${salesTarget ?? ''}:${revenueTarget ?? ''}:${open}`}
          onSubmit={handleSubmit}
        >
          <input name="month" type="hidden" value={`${month}-01`} />
          <div className="space-y-2">
            <Label htmlFor="dashboard-target-month">
              {ptBR.dashboard.targetDialog.month}
            </Label>
            <Input id="dashboard-target-month" readOnly value={monthLabel} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dashboard-sales-target">
              {ptBR.dashboard.targetDialog.salesTarget}
            </Label>
            <Input
              id="dashboard-sales-target"
              inputMode="numeric"
              max={2_147_483_647}
              min={0}
              name="salesTarget"
              placeholder={ptBR.dashboard.targetDialog.salesPlaceholder}
              required
              step={1}
              type="number"
              defaultValue={salesTarget ?? ''}
            />
            <p className="text-meta">{ptBR.dashboard.targetDialog.salesHelp}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dashboard-revenue-target">
              {ptBR.dashboard.targetDialog.revenueTarget}
            </Label>
            <Input
              id="dashboard-revenue-target"
              inputMode="decimal"
              name="revenueTarget"
              placeholder={ptBR.dashboard.targetDialog.revenuePlaceholder}
              type="text"
              defaultValue={formatRevenueTarget(revenueTarget)}
            />
            <p className="text-meta">
              {ptBR.dashboard.targetDialog.revenueHelp}
            </p>
          </div>
          {error ? (
            <p className="text-[13px] text-alerta" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              onClick={() => handleOpenChange(false)}
              type="button"
              variant="secondary"
            >
              {ptBR.dashboard.targetDialog.cancel}
            </Button>
            <Button disabled={pending} type="submit">
              {pending
                ? ptBR.dashboard.targetDialog.saving
                : ptBR.dashboard.targetDialog.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
