'use client';

import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { AiSection, aiSectionRowClass } from '@/components/ai/ai-section';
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
      <AiSection
        description={ptBR.aiSettings.pages.payment.methodsDescription}
        title={ptBR.aiSettings.pages.payment.methods}
        titleId="ai-payment-methods-title"
      >
        <div
          aria-labelledby="ai-payment-methods-title"
          className="mt-3 grid border-t border-fio pt-1 sm:grid-cols-2"
          role="group"
        >
          {methods.map((method) => (
            <label
              className="flex min-h-11 items-center gap-2 text-size-label text-marinho"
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
