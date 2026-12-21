'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  createPaymentMethodAction,
  updatePaymentMethodLabelAction,
  updatePaymentMethodSettingsAction,
} from '@/app/(app)/ia/actions';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { AiSection, aiSectionRowClass } from '@/components/ai/ai-section';
import {
  AiSettingsShell,
  useAiSettingsSave,
} from '@/components/ai/ai-settings-shell';
import type { AiPaymentMethodRow, AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

type SettingsProps = {
  settings: AiSettingsRow;
  updatedLabel: string;
};

type AiPaymentFormProps = SettingsProps & {
  methods: AiPaymentMethodRow[];
};

function PaymentMethodRow({ method }: { method: AiPaymentMethodRow }) {
  const router = useRouter();
  const [label, setLabel] = useState(method.label);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLabel(method.label);
  }, [method.label]);

  async function saveLabel() {
    if (label.trim() === method.label) return;

    setSaving(true);
    try {
      const result = await updatePaymentMethodLabelAction({
        key: method.key,
        label,
      });
      if ('error' in result) {
        notify.error(result.error);
        setLabel(method.label);
        return;
      }
      router.refresh();
    } catch {
      notify.error(ptBR.aiSettings.common.saveError);
    } finally {
      setSaving(false);
    }
  }

  async function saveSettings(
    field: 'enabled' | 'requires_down_payment' | 'allows_installments',
    value: boolean,
  ) {
    setSaving(true);
    try {
      const result = await updatePaymentMethodSettingsAction({
        key: method.key,
        field,
        value,
      });
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      router.refresh();
    } catch {
      notify.error(ptBR.aiSettings.common.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-fio py-3">
      <Input
        aria-label={`${ptBR.aiSettings.pages.payment.methodLabel}: ${method.label}`}
        disabled={saving}
        maxLength={60}
        onBlur={saveLabel}
        onChange={(event) => setLabel(event.target.value)}
        value={label}
      />
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
        <label className="flex min-h-10 items-center gap-2 text-size-label text-marinho">
          <span className="min-w-0 flex-1">
            {ptBR.aiSettings.pages.payment.active}
          </span>
          <Toggle
            aria-label={`${ptBR.aiSettings.pages.payment.active}: ${method.label}`}
            checked={method.enabled}
            disabled={saving}
            onCheckedChange={(value) => saveSettings('enabled', value)}
          />
        </label>
        <label className="flex min-h-10 items-center gap-2 text-size-label text-marinho">
          <span className="min-w-0 flex-1">
            {ptBR.aiSettings.pages.payment.requiresDownPayment}
          </span>
          <Toggle
            aria-label={`${ptBR.aiSettings.pages.payment.requiresDownPayment}: ${method.label}`}
            checked={method.requires_down_payment}
            disabled={saving}
            onCheckedChange={(value) =>
              saveSettings('requires_down_payment', value)
            }
          />
        </label>
        <label className="flex min-h-10 items-center gap-2 text-size-label text-marinho">
          <span className="min-w-0 flex-1">
            {ptBR.aiSettings.pages.payment.allowsInstallments}
          </span>
          <Toggle
            aria-label={`${ptBR.aiSettings.pages.payment.allowsInstallments}: ${method.label}`}
            checked={method.allows_installments}
            disabled={saving}
            onCheckedChange={(value) =>
              saveSettings('allows_installments', value)
            }
          />
        </label>
      </div>
    </div>
  );
}

export function AiPaymentForm({
  methods,
  settings,
  updatedLabel,
}: AiPaymentFormProps) {
  const form = useAiSettingsSave('payment', {
    payment_condition: settings.payment_condition,
    max_installments: settings.max_installments,
    can_state_prices: settings.can_state_prices,
  });
  const router = useRouter();
  const [newLabel, setNewLabel] = useState('');
  const [creating, setCreating] = useState(false);

  async function addPaymentMethod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    try {
      const result = await createPaymentMethodAction({ label: newLabel });
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      setNewLabel('');
      router.refresh();
    } catch {
      notify.error(ptBR.aiSettings.common.saveError);
    } finally {
      setCreating(false);
    }
  }

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.payment.description}
      dirty={form.dirty}
      enabled={settings.enabled}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.payment.title}
      updatedLabel={updatedLabel}
    >
      <AiSection
        description={ptBR.aiSettings.pages.payment.methodsDescription}
        title={ptBR.aiSettings.pages.payment.methods}
        titleId="ai-payment-methods-title"
      >
        <div aria-labelledby="ai-payment-methods-title" className="mt-3">
          {methods.map((method) => (
            <PaymentMethodRow key={method.key} method={method} />
          ))}
          <form
            className="flex flex-col gap-3 border-t border-fio py-3 sm:flex-row sm:items-center"
            onSubmit={addPaymentMethod}
          >
            <Input
              className="sm:flex-1"
              aria-label={ptBR.aiSettings.pages.payment.addMethod}
              disabled={creating}
              maxLength={60}
              onChange={(event) => setNewLabel(event.target.value)}
              placeholder={ptBR.aiSettings.pages.payment.addMethodPlaceholder}
              value={newLabel}
            />
            <Button
              className="shrink-0"
              disabled={creating || newLabel.trim() === ''}
              size="sm"
              type="submit"
              variant="secondary"
            >
              {ptBR.aiSettings.pages.payment.addMethod}
            </Button>
          </form>
        </div>
      </AiSection>
      <AiSection
        description={ptBR.aiSettings.pages.payment.conditionDescription}
        title={ptBR.aiSettings.pages.payment.condition}
        titleId="ai-payment-condition-title"
      >
        <Textarea
          aria-labelledby="ai-payment-condition-title"
          className="mt-3"
          id="ai-payment-condition"
          maxLength={500}
          onChange={(event) =>
            form.setValues((current) => ({
              ...current,
              payment_condition: event.target.value,
            }))
          }
          placeholder={ptBR.aiSettings.pages.payment.conditionPlaceholder}
          value={form.values.payment_condition}
        />
        <div className={`mt-3 ${aiSectionRowClass}`}>
          <Label className="min-w-0 flex-1" htmlFor="ai-max-installments">
            {ptBR.aiSettings.pages.payment.installments}
          </Label>
          <Input
            className="w-36 shrink-0"
            id="ai-max-installments"
            max={36}
            min={1}
            onChange={(event) =>
              form.setValues((current) => ({
                ...current,
                max_installments:
                  event.target.value === '' ? null : Number(event.target.value),
              }))
            }
            placeholder={ptBR.aiSettings.pages.payment.noInstallmentLimit}
            type="number"
            value={form.values.max_installments ?? ''}
          />
        </div>
      </AiSection>
      <AiSection>
        <label className="flex items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-size-card-subtitle font-semibold text-marinho">
              {ptBR.aiSettings.pages.payment.canStatePrices}
            </span>
            <span className="mt-1 block text-size-caption text-texto2">
              {ptBR.aiSettings.pages.payment.priceHelp}
            </span>
          </span>
          <Toggle
            aria-label={ptBR.aiSettings.pages.payment.canStatePrices}
            checked={form.values.can_state_prices}
            onCheckedChange={(can_state_prices) =>
              form.setValues((current) => ({
                ...current,
                can_state_prices,
              }))
            }
          />
        </label>
      </AiSection>
    </AiSettingsShell>
  );
}

export function AiRecordsPlaceholder({
  settings,
  updatedLabel,
}: SettingsProps) {
  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.logs.description}
      enabled={settings.enabled}
      title={ptBR.aiSettings.pages.logs.title}
      updatedLabel={updatedLabel}
    >
      <Card className="border-fio bg-branco p-8 text-center">
        <p className="text-size-label text-texto2">
          {ptBR.aiSettings.pages.logs.empty}
        </p>
      </Card>
    </AiSettingsShell>
  );
}
