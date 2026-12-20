'use client';

import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import {
  AiSettingsShell,
  useAiSettingsSave,
} from '@/components/ai/ai-settings-shell';
import type { AiSettingsRow } from '@/lib/ai/data';
import { ptBR } from '@/lib/i18n/pt-BR';

type SettingsProps = {
  settings: AiSettingsRow;
  updatedLabel: string;
};

type PaymentMethod = keyof typeof ptBR.aiSettings.paymentMethods;

export function AiPaymentForm({ settings, updatedLabel }: SettingsProps) {
  const form = useAiSettingsSave('payment', {
    payment_methods: settings.payment_methods,
    payment_condition: settings.payment_condition,
    max_installments: settings.max_installments,
    can_state_prices: settings.can_state_prices,
  });
  const methods = Object.keys(
    ptBR.aiSettings.paymentMethods,
  ) as PaymentMethod[];

  function toggleMethod(method: PaymentMethod, checked: boolean) {
    form.setValues((current) => ({
      ...current,
      payment_methods: checked
        ? [...current.payment_methods, method]
        : current.payment_methods.filter((value) => value !== method),
    }));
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
      <Card className="space-y-5 border-fio bg-branco p-5">
        <fieldset className="space-y-3">
          <legend className="text-size-body font-semibold text-marinho">
            {ptBR.aiSettings.pages.payment.methods}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((method) => (
              <label
                className="flex items-center gap-2 text-size-label text-marinho"
                key={method}
              >
                <Checkbox
                  checked={form.values.payment_methods.includes(method)}
                  onCheckedChange={(checked) =>
                    toggleMethod(method, checked === true)
                  }
                />
                <span>{ptBR.aiSettings.paymentMethods[method]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="ai-payment-condition">
            {ptBR.aiSettings.pages.payment.condition}
          </Label>
          <Textarea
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
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-max-installments">
            {ptBR.aiSettings.pages.payment.installments}
          </Label>
          <Input
            className="max-w-40"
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
        <div className="space-y-2 border-t border-fio pt-4">
          <label className="flex items-center justify-between gap-4 text-size-body font-medium text-marinho">
            <span>{ptBR.aiSettings.pages.payment.canStatePrices}</span>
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
          <p className="text-size-label text-texto2">
            {ptBR.aiSettings.pages.payment.priceHelp}
          </p>
        </div>
      </Card>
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
