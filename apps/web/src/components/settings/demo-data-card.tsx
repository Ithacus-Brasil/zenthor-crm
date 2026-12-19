'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { removeDemoDataAction } from '@/app/(app)/ajustes/sistema/demo-actions';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { notify } from '@/lib/notify';
import { demoDataTableKeys, type DemoDataCounts } from '@/lib/demo-data';
import { ptBR } from '@/lib/i18n/pt-BR';

const numberFormatter = new Intl.NumberFormat('pt-BR');

type DemoDataCardProps = {
  counts: DemoDataCounts | null;
  loadError: boolean;
};

function DemoDataCard({ counts, loadError }: DemoDataCardProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setConfirmation('');
  }

  async function removeDemoData() {
    if (confirmation !== 'REMOVER' || pending) return;
    setPending(true);
    try {
      const result = await removeDemoDataAction(confirmation);
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      notify.success(
        ptBR.settings.system.demoData.removed(result.counts.total),
      );
      handleOpenChange(false);
      router.refresh();
    } catch {
      notify.error(ptBR.settings.system.demoData.removeError);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{ptBR.settings.system.demoData.title}</CardTitle>
          <CardDescription>
            {ptBR.settings.system.demoData.description}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadError || !counts ? (
            <p
              aria-live="polite"
              className="rounded-control border border-alerta/20 bg-alerta/8 p-3 text-body text-alerta"
              role="alert"
            >
              {ptBR.settings.system.demoData.loadError}
            </p>
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between border-b border-fio pb-3">
                <span className="text-body text-texto2">
                  {ptBR.settings.system.demoData.total}
                </span>
                <span className="text-section-title text-marinho">
                  {numberFormatter.format(counts.total)}
                </span>
              </div>
              <dl className="grid gap-x-10 gap-y-2 sm:grid-cols-2">
                {demoDataTableKeys.map((table) => (
                  <div
                    className="flex items-center justify-between gap-3 text-body"
                    key={table}
                  >
                    <dt className="text-texto2">
                      {ptBR.settings.system.demoData.tables[table]}
                    </dt>
                    <dd className="font-medium text-marinho">
                      {numberFormatter.format(counts[table])}
                    </dd>
                  </div>
                ))}
              </dl>
              {counts.total === 0 ? (
                <p className="mt-4 text-body text-texto2" role="status">
                  {ptBR.settings.system.demoData.empty}
                </p>
              ) : (
                <Button
                  className="mt-5"
                  onClick={() => setOpen(true)}
                  type="button"
                  variant="destructive"
                >
                  {ptBR.settings.system.demoData.remove}
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Modal
        cancelDisabled={pending}
        confirmDisabled={pending || confirmation !== 'REMOVER'}
        confirmLabel={
          pending
            ? ptBR.settings.system.demoData.removing
            : ptBR.settings.system.demoData.confirm
        }
        confirmVariant="destructive-solid"
        info={ptBR.settings.system.demoData.modalInfo}
        onConfirm={() => void removeDemoData()}
        onOpenChange={handleOpenChange}
        open={open}
        title={ptBR.settings.system.demoData.modalTitle}
      >
        <label
          className="block space-y-1.5 text-label font-medium text-marinho"
          htmlFor="demo-data-confirmation"
        >
          {ptBR.settings.system.demoData.confirmLabel}
          <Input
            autoComplete="off"
            id="demo-data-confirmation"
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder={ptBR.settings.system.demoData.confirmPlaceholder}
            value={confirmation}
          />
        </label>
      </Modal>
    </>
  );
}

export { DemoDataCard };
