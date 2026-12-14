'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { formatCurrencyBRL, parseBRL } from '@zenthor/core';
import {
  createFixedCostAction,
  deleteFixedCostAction,
  saveCostSettingsAction,
  updateFixedCostAction,
} from '@/app/(app)/ajustes/costs-actions';
import { useFormAction } from '@/components/forms/use-form-action';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { SettingsLabel } from '@/components/settings/settings-label';
import { ptBR } from '@/lib/i18n/pt-BR';

type CostSettings = {
  usd_brl_rate: number;
  ai_budget_usd: number;
};

type FixedCost = {
  id: string;
  name: string;
  amount: number;
  currency: string;
};

function formatDecimalInput(value: number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits,
  }).format(value);
}

function formatCurrency(value: number, currency: string) {
  return currency === 'USD'
    ? new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'USD',
      }).format(value)
    : formatCurrencyBRL(value);
}

function FixedCostDialog({
  cost,
  onOpenChange,
  onSaved,
  open,
}: {
  cost: FixedCost | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  open: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'BRL' | 'USD'>('BRL');
  const action = useMemo(
    () =>
      cost ? updateFixedCostAction.bind(null, cost.id) : createFixedCostAction,
    [cost],
  );
  const [state, onSubmit, pending] = useFormAction(action);
  const parsedAmount = parseBRL(amount);
  const valid =
    name.trim().length > 0 &&
    name.trim().length <= 80 &&
    parsedAmount !== null &&
    parsedAmount >= 0;

  useEffect(() => {
    if (!open) return;
    setName(cost?.name ?? '');
    setAmount(cost ? formatDecimalInput(cost.amount) : '');
    setCurrency(cost?.currency === 'USD' ? 'USD' : 'BRL');
  }, [cost, open]);

  useEffect(() => {
    if (!state?.ok) return;
    onSaved();
    onOpenChange(false);
  }, [onOpenChange, onSaved, state]);

  return (
    <Modal
      cancelLabel={ptBR.settings.costs.cancel}
      confirmDisabled={pending || !valid}
      confirmLabel={ptBR.settings.costs.saveFixedCost}
      onConfirm={() => formRef.current?.requestSubmit()}
      onOpenChange={onOpenChange}
      open={open}
      subtitle={ptBR.settings.costs.fixedCostDescription}
      title={
        cost ? ptBR.settings.costs.editTitle : ptBR.settings.costs.createTitle
      }
    >
      <form
        className="space-y-4"
        method="post"
        onSubmit={onSubmit}
        ref={formRef}
      >
        <div className="space-y-2">
          <SettingsLabel htmlFor="fixed-cost-name">
            {ptBR.settings.costs.name}
          </SettingsLabel>
          <Input
            autoComplete="off"
            id="fixed-cost-name"
            maxLength={80}
            name="name"
            onChange={(event) => setName(event.target.value)}
            required
            value={name}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <SettingsLabel htmlFor="fixed-cost-amount">
              {ptBR.settings.costs.amount}
            </SettingsLabel>
            <Input
              id="fixed-cost-amount"
              inputMode="decimal"
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0,00"
              required
              value={amount}
            />
          </div>
          <div className="space-y-2">
            <SettingsLabel htmlFor="fixed-cost-currency">
              {ptBR.settings.costs.currency}
            </SettingsLabel>
            <Select
              onValueChange={(value) =>
                setCurrency(value === 'USD' ? 'USD' : 'BRL')
              }
              value={currency}
            >
              <SelectTrigger id="fixed-cost-currency">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BRL">{ptBR.settings.costs.brl}</SelectItem>
                <SelectItem value="USD">{ptBR.settings.costs.usd}</SelectItem>
              </SelectContent>
            </Select>
            <input name="currency" type="hidden" value={currency} />
          </div>
        </div>
        <SettingsActionMessage
          state={state}
          successMessage={
            cost
              ? ptBR.settings.costs.fixedCostSaved
              : ptBR.settings.costs.fixedCostAdded
          }
        />
      </form>
    </Modal>
  );
}

export function CrmCostsManager({
  fixedCosts,
  settings,
}: {
  fixedCosts: FixedCost[];
  settings: CostSettings;
}) {
  const router = useRouter();
  const [rate, setRate] = useState(
    formatDecimalInput(settings.usd_brl_rate, 4),
  );
  const [budget, setBudget] = useState(
    formatDecimalInput(settings.ai_budget_usd),
  );
  const [settingsState, settingsOnSubmit, settingsPending] = useFormAction(
    saveCostSettingsAction,
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCost, setEditingCost] = useState<FixedCost | null>(null);
  const [deletingCost, setDeletingCost] = useState<FixedCost | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, startDelete] = useTransition();

  useEffect(() => {
    setRate(formatDecimalInput(settings.usd_brl_rate, 4));
    setBudget(formatDecimalInput(settings.ai_budget_usd));
  }, [settings.ai_budget_usd, settings.usd_brl_rate]);

  useEffect(() => {
    if (settingsState?.ok) router.refresh();
  }, [router, settingsState]);

  function openCreateDialog() {
    setEditingCost(null);
    setEditorOpen(true);
  }

  function openEditDialog(cost: FixedCost) {
    setEditingCost(cost);
    setEditorOpen(true);
  }

  function deleteCost() {
    if (!deletingCost) return;
    setDeleteError(null);
    startDelete(async () => {
      const result = await deleteFixedCostAction(deletingCost.id);
      if (result?.error) {
        setDeleteError(result.error);
        return;
      }
      setDeletingCost(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-card border-fio bg-branco">
        <CardHeader>
          <CardTitle className="text-[15px] font-semibold leading-[1.35]">
            {ptBR.settings.costs.quoteAndLimit}
          </CardTitle>
          <CardDescription className="text-[13px] text-texto2">
            {ptBR.settings.costs.quoteAndLimitDescription}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            method="post"
            onSubmit={settingsOnSubmit}
          >
            <div className="flex flex-col gap-2">
              <SettingsLabel htmlFor="cost-usd-brl-rate">
                {ptBR.settings.costs.usdBrlRate}
              </SettingsLabel>
              <Input
                id="cost-usd-brl-rate"
                inputMode="decimal"
                name="usd_brl_rate"
                onChange={(event) => setRate(event.target.value)}
                required
                value={rate}
              />
            </div>
            <div className="flex flex-col gap-2">
              <SettingsLabel htmlFor="cost-ai-budget">
                {ptBR.settings.costs.aiBudget}
              </SettingsLabel>
              <Input
                id="cost-ai-budget"
                inputMode="decimal"
                name="ai_budget_usd"
                onChange={(event) => setBudget(event.target.value)}
                required
                value={budget}
              />
            </div>
            <Button
              className="self-end"
              disabled={settingsPending}
              type="submit"
            >
              {ptBR.settings.costs.saveSettings}
            </Button>
            <div className="sm:col-span-3">
              <SettingsActionMessage
                state={settingsState}
                successMessage={ptBR.settings.costs.settingsSaved}
              />
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-card border-fio bg-branco">
        <CardHeader className="flex-row items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="text-[15px] font-semibold leading-[1.35]">
              {ptBR.settings.costs.fixedTitle}
            </CardTitle>
            <CardDescription className="text-[13px] text-texto2">
              {ptBR.settings.costs.fixedDescription}
            </CardDescription>
          </div>
          <Button onClick={openCreateDialog} type="button">
            <Plus aria-hidden="true" size={16} />
            {ptBR.settings.costs.addFixedCost}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {fixedCosts.length === 0 ? (
            <p className="text-[13px] text-texto2">
              {ptBR.settings.costs.noFixedCosts}
            </p>
          ) : (
            <ul className="divide-y divide-fio rounded-card border border-fio">
              {fixedCosts.map((cost) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  key={cost.id}
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-marinho">
                      {cost.name}
                    </p>
                    <p className="text-[12px] text-texto2">
                      {formatCurrency(cost.amount, cost.currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      aria-label={`${ptBR.settings.costs.edit} ${cost.name}`}
                      className="size-8 p-0"
                      onClick={() => openEditDialog(cost)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Pencil aria-hidden="true" size={15} />
                    </Button>
                    <Button
                      aria-label={`${ptBR.settings.costs.delete} ${cost.name}`}
                      className="size-8 p-0 text-alerta"
                      onClick={() => {
                        setDeleteError(null);
                        setDeletingCost(cost);
                      }}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" size={15} />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {editorOpen ? (
        <FixedCostDialog
          cost={editingCost}
          onOpenChange={setEditorOpen}
          onSaved={() => router.refresh()}
          open={editorOpen}
        />
      ) : null}
      <Modal
        cancelLabel={ptBR.settings.costs.cancel}
        confirmDisabled={deletePending}
        confirmLabel={ptBR.settings.costs.confirmDelete}
        onConfirm={deleteCost}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingCost(null);
            setDeleteError(null);
          }
        }}
        open={deletingCost !== null}
        subtitle={ptBR.settings.costs.deleteConfirm}
        title={ptBR.settings.costs.deleteTitle}
      >
        {deletingCost ? (
          <div className="space-y-3">
            <p className="text-[13px] text-texto2">{deletingCost.name}</p>
            {deleteError ? (
              <p className="text-[12px] text-alerta" role="alert">
                {deleteError}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
