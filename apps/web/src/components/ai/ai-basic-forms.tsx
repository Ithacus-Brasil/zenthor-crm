'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import {
  AiSettingsShell,
  useAiSettingsSave,
} from '@/components/ai/ai-settings-shell';
import type { AiSettingsRow } from '@/lib/ai/data';
import type { QualificationField } from '@/lib/ai/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { Database } from '@zenthor/db';

type SettingsProps = {
  settings: AiSettingsRow;
  updatedLabel: string;
};

export function AiInstructionsForm({ settings, updatedLabel }: SettingsProps) {
  const form = useAiSettingsSave('instructions', {
    instructions: settings.instructions,
  });

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.instructions.description}
      dirty={form.dirty}
      enabled={settings.enabled}
      error={form.error}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.instructions.title}
      updatedLabel={updatedLabel}
    >
      <Card className="space-y-3 border-fio bg-branco p-5">
        <Label htmlFor="ai-instructions">
          {ptBR.aiSettings.pages.instructions.label}
        </Label>
        <Textarea
          id="ai-instructions"
          maxLength={4000}
          onChange={(event) =>
            form.setValues({ instructions: event.target.value })
          }
          rows={10}
          value={form.values.instructions}
        />
        <p className="text-right text-meta text-texto2" aria-live="polite">
          {ptBR.aiSettings.pages.instructions.counter.replace(
            '{count}',
            String(form.values.instructions.length),
          )}
        </p>
      </Card>
    </AiSettingsShell>
  );
}

export function AiToneForm({ settings, updatedLabel }: SettingsProps) {
  const form = useAiSettingsSave('tone', {
    tone_formality: settings.tone_formality,
    emojis_enabled: settings.emojis_enabled,
    max_message_chars: settings.max_message_chars,
    tone_notes: settings.tone_notes,
  });

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.tone.description}
      dirty={form.dirty}
      enabled={settings.enabled}
      error={form.error}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.tone.title}
      updatedLabel={updatedLabel}
    >
      <Card className="space-y-6 border-fio bg-branco p-5">
        <div className="space-y-2">
          <Label>{ptBR.aiSettings.pages.tone.title}</Label>
          <SegmentedControl
            ariaLabel={ptBR.aiSettings.pages.tone.title}
            onValueChange={(value) =>
              form.setValues((current) => ({
                ...current,
                tone_formality: value as 'casual' | 'formal',
              }))
            }
            options={[
              { value: 'casual', label: ptBR.aiSettings.pages.tone.informal },
              { value: 'formal', label: ptBR.aiSettings.pages.tone.formal },
            ]}
            value={form.values.tone_formality}
          />
        </div>
        <label className="flex items-center justify-between gap-4 text-[13px] text-marinho">
          <span>{ptBR.aiSettings.pages.tone.emojis}</span>
          <Toggle
            aria-label={ptBR.aiSettings.pages.tone.emojis}
            checked={form.values.emojis_enabled}
            onCheckedChange={(emojis_enabled) =>
              form.setValues((current) => ({ ...current, emojis_enabled }))
            }
          />
        </label>
        <div className="space-y-2">
          <Label htmlFor="ai-max-message-chars">
            {ptBR.aiSettings.pages.tone.maxMessageChars}
          </Label>
          <div className="flex items-center gap-3">
            <Input
              className="max-w-40"
              id="ai-max-message-chars"
              max={1000}
              min={80}
              onChange={(event) =>
                form.setValues((current) => ({
                  ...current,
                  max_message_chars: Number(event.target.value),
                }))
              }
              type="number"
              value={form.values.max_message_chars}
            />
            <span className="text-[13px] text-texto2">
              {ptBR.aiSettings.pages.tone.characters}
            </span>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-tone-notes">
            {ptBR.aiSettings.pages.tone.toneNotes}
          </Label>
          <Textarea
            id="ai-tone-notes"
            maxLength={1000}
            onChange={(event) =>
              form.setValues((current) => ({
                ...current,
                tone_notes: event.target.value,
              }))
            }
            placeholder={ptBR.aiSettings.pages.tone.toneNotesPlaceholder}
            value={form.values.tone_notes}
          />
        </div>
      </Card>
    </AiSettingsShell>
  );
}

export function AiQualificationForm({ settings, updatedLabel }: SettingsProps) {
  const initialFields =
    settings.qualification_fields as unknown as QualificationField[];
  const form = useAiSettingsSave('qualification', {
    qualification_fields: initialFields,
    qualification_notes: settings.qualification_notes,
  });

  function updateField(index: number, changes: Partial<QualificationField>) {
    form.setValues((current) => ({
      ...current,
      qualification_fields: current.qualification_fields.map((field, i) =>
        i === index
          ? {
              ...field,
              ...changes,
              ...(changes.enabled === false ? { required: false } : {}),
            }
          : field,
      ),
    }));
  }

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.qualification.description}
      dirty={form.dirty}
      enabled={settings.enabled}
      error={form.error}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.qualification.title}
      updatedLabel={updatedLabel}
    >
      <Card className="divide-y divide-fio border-fio bg-branco px-5">
        {form.values.qualification_fields.map((field, index) => {
          const label =
            ptBR.aiSettings.pages.qualification.fields[index] ?? field.key;
          const locked = index < 3;
          const askId = `ai-qualification-${field.key}`;
          const requiredId = `ai-required-${field.key}`;

          return (
            <div
              className="flex flex-wrap items-center justify-between gap-4 py-4"
              key={field.key}
            >
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-marinho">{label}</p>
                {locked ? (
                  <p className="mt-1 text-meta text-texto2">
                    {ptBR.aiSettings.pages.qualification.requiredLock}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-5">
                <label
                  className="flex items-center gap-2 text-[13px] text-marinho"
                  htmlFor={askId}
                >
                  <span>{ptBR.aiSettings.pages.qualification.ask}</span>
                  <Toggle
                    aria-label={`${ptBR.aiSettings.pages.qualification.ask}: ${label}`}
                    checked={field.enabled}
                    disabled={locked}
                    id={askId}
                    onCheckedChange={(enabled) =>
                      updateField(index, { enabled })
                    }
                  />
                </label>
                <label
                  className="flex items-center gap-2 text-[13px] text-marinho"
                  htmlFor={requiredId}
                >
                  <Checkbox
                    checked={field.required}
                    disabled={locked || !field.enabled}
                    id={requiredId}
                    onCheckedChange={(checked) =>
                      updateField(index, { required: checked === true })
                    }
                  />
                  <span>{ptBR.aiSettings.pages.qualification.required}</span>
                </label>
              </div>
            </div>
          );
        })}
      </Card>
      <Card className="space-y-2 border-fio bg-branco p-5">
        <Label htmlFor="ai-qualification-notes">
          {ptBR.aiSettings.pages.qualification.notes}
        </Label>
        <Textarea
          id="ai-qualification-notes"
          maxLength={1000}
          onChange={(event) =>
            form.setValues((current) => ({
              ...current,
              qualification_notes: event.target.value,
            }))
          }
          placeholder={ptBR.aiSettings.pages.qualification.notesPlaceholder}
          value={form.values.qualification_notes}
        />
      </Card>
    </AiSettingsShell>
  );
}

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
      error={form.error}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.payment.title}
      updatedLabel={updatedLabel}
    >
      <Card className="space-y-5 border-fio bg-branco p-5">
        <fieldset className="space-y-3">
          <legend className="text-[14px] font-semibold text-marinho">
            {ptBR.aiSettings.pages.payment.methods}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((method) => (
              <label
                className="flex items-center gap-2 text-[13px] text-marinho"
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
          <label className="flex items-center justify-between gap-4 text-[14px] font-medium text-marinho">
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
          <p className="text-[13px] text-texto2">
            {ptBR.aiSettings.pages.payment.priceHelp}
          </p>
        </div>
      </Card>
    </AiSettingsShell>
  );
}

function cityKey(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

export function AiCitiesForm({ settings, updatedLabel }: SettingsProps) {
  const [cityInput, setCityInput] = useState('');
  const form = useAiSettingsSave('cities', {
    visit_cities: settings.visit_cities,
    other_city_instructions: settings.other_city_instructions,
  });

  function addCity() {
    const city = cityInput.trim();
    if (
      !city ||
      form.values.visit_cities.length >= 30 ||
      form.values.visit_cities.some(
        (existing) => cityKey(existing) === cityKey(city),
      )
    ) {
      setCityInput('');
      return;
    }

    form.setValues((current) => ({
      ...current,
      visit_cities: [...current.visit_cities, city],
    }));
    setCityInput('');
  }

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.cities.description}
      dirty={form.dirty}
      enabled={settings.enabled}
      error={form.error}
      onSave={form.save}
      saving={form.saving}
      title={ptBR.aiSettings.pages.cities.title}
      updatedLabel={updatedLabel}
    >
      <Card className="space-y-5 border-fio bg-branco p-5">
        <div className="space-y-2">
          <Label htmlFor="ai-city-input">
            {ptBR.aiSettings.pages.cities.cities}
          </Label>
          <div className="flex gap-2">
            <Input
              id="ai-city-input"
              maxLength={60}
              onChange={(event) => setCityInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addCity();
                }
              }}
              placeholder={ptBR.aiSettings.pages.cities.cityPlaceholder}
              value={cityInput}
            />
            <Button
              disabled={form.values.visit_cities.length >= 30}
              onClick={addCity}
              type="button"
              variant="secondary"
            >
              {ptBR.aiSettings.common.add}
            </Button>
          </div>
          <ul
            aria-label={ptBR.aiSettings.pages.cities.cities}
            className="flex flex-wrap gap-2"
          >
            {form.values.visit_cities.map((city, index) => (
              <li
                className="flex items-center gap-1 rounded-full border border-fio bg-fundo px-3 py-1 text-[13px] text-marinho"
                key={`${city}-${index}`}
              >
                <span>{city}</span>
                <button
                  aria-label={`Remover ${city}`}
                  className="rounded-full px-1 text-texto2 hover:bg-faixa"
                  onClick={() =>
                    form.setValues((current) => ({
                      ...current,
                      visit_cities: current.visit_cities.filter(
                        (_, cityIndex) => cityIndex !== index,
                      ),
                    }))
                  }
                  type="button"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-other-city">
            {ptBR.aiSettings.pages.cities.otherCity}
          </Label>
          <Textarea
            id="ai-other-city"
            maxLength={1000}
            onChange={(event) =>
              form.setValues((current) => ({
                ...current,
                other_city_instructions: event.target.value,
              }))
            }
            placeholder={ptBR.aiSettings.pages.cities.otherCityPlaceholder}
            value={form.values.other_city_instructions}
          />
        </div>
      </Card>
    </AiSettingsShell>
  );
}

type StoreInfo = Pick<
  Database['public']['Tables']['store_settings']['Row'],
  'address' | 'map_link' | 'phone' | 'store_name'
>;
type OpeningHour = Pick<
  Database['public']['Tables']['opening_hours']['Row'],
  'closed' | 'closes_at' | 'opens_at' | 'weekday'
>;
type Holiday = Pick<
  Database['public']['Tables']['holidays']['Row'],
  'date' | 'id' | 'label'
>;

export function AiStoreSummary({
  settings,
  updatedLabel,
  store,
  openingHours,
  holidays,
}: SettingsProps & {
  store: StoreInfo;
  openingHours: OpeningHour[];
  holidays: Holiday[];
}) {
  const weekdays = [
    'Domingo',
    'Segunda-feira',
    'Terça-feira',
    'Quarta-feira',
    'Quinta-feira',
    'Sexta-feira',
    'Sábado',
  ];

  return (
    <AiSettingsShell
      description={ptBR.aiSettings.pages.store.description}
      enabled={settings.enabled}
      title={ptBR.aiSettings.pages.store.title}
      updatedLabel={updatedLabel}
    >
      <Card className="space-y-5 border-fio bg-branco p-5">
        <div className="space-y-1">
          <h2 className="text-[14px] font-semibold text-marinho">
            {ptBR.aiSettings.pages.store.storeName}
          </h2>
          <p className="text-[13px] text-texto2">
            {store.store_name || ptBR.aiSettings.pages.store.empty}
          </p>
        </div>
        <div className="space-y-1">
          <h2 className="text-[14px] font-semibold text-marinho">
            {ptBR.aiSettings.pages.store.address}
          </h2>
          <p className="text-[13px] text-texto2">
            {store.address || ptBR.aiSettings.pages.store.empty}
          </p>
          {store.map_link ? (
            <a
              className="text-[13px] font-medium text-marinho underline"
              href={store.map_link}
              rel="noreferrer"
              target="_blank"
            >
              {ptBR.aiSettings.pages.store.map}
            </a>
          ) : null}
        </div>
        <div className="space-y-1">
          <h2 className="text-[14px] font-semibold text-marinho">
            {ptBR.aiSettings.pages.store.phone}
          </h2>
          <p className="text-[13px] text-texto2">
            {store.phone || ptBR.aiSettings.pages.store.empty}
          </p>
        </div>
      </Card>
      <Card className="space-y-3 border-fio bg-branco p-5">
        <h2 className="text-[14px] font-semibold text-marinho">
          {ptBR.aiSettings.pages.store.openingHours}
        </h2>
        <ul className="space-y-2">
          {weekdays.map((weekday, index) => {
            const hour = openingHours.find((item) => item.weekday === index);
            const hours = !hour
              ? ptBR.aiSettings.pages.store.empty
              : hour.closed
                ? ptBR.aiSettings.pages.store.closed
                : hour.opens_at && hour.closes_at
                  ? `${hour.opens_at.slice(0, 5)}–${hour.closes_at.slice(0, 5)}`
                  : ptBR.aiSettings.pages.store.empty;
            return (
              <li
                className="flex justify-between gap-4 text-[13px] text-texto2"
                key={weekday}
              >
                <span>{weekday}</span>
                <span>{hours}</span>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card className="space-y-3 border-fio bg-branco p-5">
        <h2 className="text-[14px] font-semibold text-marinho">
          {ptBR.aiSettings.pages.store.holidays}
        </h2>
        {holidays.length ? (
          <ul className="space-y-2">
            {holidays.map((holiday) => (
              <li
                className="flex justify-between gap-4 text-[13px] text-texto2"
                key={holiday.id}
              >
                <span>{holiday.label}</span>
                <span>{holiday.date.split('-').reverse().join('/')}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-texto2">
            {ptBR.aiSettings.pages.store.empty}
          </p>
        )}
      </Card>
      <Button asChild variant="secondary">
        <Link href="/ajustes/loja">{ptBR.aiSettings.pages.store.edit}</Link>
      </Button>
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
        <p className="text-[13px] text-texto2">
          {ptBR.aiSettings.pages.logs.empty}
        </p>
      </Card>
    </AiSettingsShell>
  );
}
