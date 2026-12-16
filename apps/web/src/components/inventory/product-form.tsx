'use client';

import { formatCurrencyBRL } from '@zenthor/core';
import type { Tables } from '@zenthor/db';
import { useEffect, useRef } from 'react';
import type { ChangeEvent, ReactNode, RefObject } from 'react';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFormAction } from '@/components/forms/use-form-action';
import {
  createProductAction,
  updateProductAction,
} from '@/app/(app)/estoque/actions';
import type { FormActionState } from '@/lib/forms';
import { ptBR } from '@/lib/i18n/pt-BR';

type Product = Tables<'products'>;

function formSnapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form).entries()));
}

function Field({
  label,
  name,
  defaultValue,
  disabled,
  type = 'text',
  required = false,
  step,
  min,
  max,
  inputMode,
  error,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  disabled: boolean;
  type?: 'text' | 'url' | 'number';
  required?: boolean;
  step?: number;
  min?: number;
  max?: number;
  inputMode?: 'decimal' | 'numeric';
  error?: string;
}) {
  const errorId = `${name}-error`;

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        defaultValue={defaultValue ?? ''}
        disabled={disabled}
        id={name}
        inputMode={inputMode}
        max={max}
        min={min}
        name={name}
        required={required}
        step={step}
        type={type}
      />
      {error ? (
        <p className="text-meta text-alerta" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function fieldErrorProps(
  fieldName: string,
  fieldErrors: NonNullable<FormActionState>['fieldErrors'],
) {
  return fieldErrors?.[fieldName]?.[0]
    ? {
        'aria-describedby': `${fieldName}-error`,
        'aria-invalid': true as const,
      }
    : {};
}

function FieldError({
  fieldName,
  fieldErrors,
}: {
  fieldName: string;
  fieldErrors: NonNullable<FormActionState>['fieldErrors'];
}) {
  const error = fieldErrors?.[fieldName]?.[0];

  return error ? (
    <p className="text-meta text-alerta" id={`${fieldName}-error`} role="alert">
      {error}
    </p>
  ) : null;
}

function Group({
  title,
  children,
  compact = false,
  compactLast = false,
}: Readonly<{
  title: string;
  children: ReactNode;
  compact?: boolean;
  compactLast?: boolean;
}>) {
  if (compact) {
    return (
      <section
        className={
          compactLast
            ? 'space-y-3 pb-0 pt-2 first:pt-0'
            : 'space-y-3 border-b border-fio py-2 first:pt-0'
        }
      >
        <h2 className="text-section-title font-semibold text-marinho">
          {title}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      </section>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      </CardContent>
    </Card>
  );
}

export function ProductForm({
  product,
  editable,
  canEditPrice,
  compactSections = false,
  formRef,
  hidePrice = false,
  onPendingChange,
  onSaved,
  onDirtyChange,
  formId,
  showActions = true,
}: {
  product?: Product;
  editable: boolean;
  canEditPrice: boolean;
  compactSections?: boolean;
  formRef?: RefObject<HTMLFormElement | null>;
  hidePrice?: boolean;
  onPendingChange?: (pending: boolean) => void;
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  formId?: string;
  showActions?: boolean;
}) {
  const action = product
    ? updateProductAction.bind(null, product.id)
    : createProductAction;
  const [state, onSubmit, pending] = useFormAction(action);
  const fieldErrors = state?.fieldErrors;
  const internalFormRef = useRef<HTMLFormElement>(null);
  const initialFormSnapshot = useRef<string | null>(null);
  const trackedFormRef = formRef ?? internalFormRef;
  const fieldsDisabled = !editable;
  const removableValue =
    product?.battery_removable === null ||
    product?.battery_removable === undefined
      ? ''
      : String(product.battery_removable);

  useEffect(() => {
    onPendingChange?.(pending);
  }, [onPendingChange, pending]);

  useEffect(() => {
    if (!onDirtyChange) return;
    const form = trackedFormRef.current;
    if (form) initialFormSnapshot.current = formSnapshot(form);
  }, [onDirtyChange, trackedFormRef]);

  useEffect(() => {
    if (!state?.ok) return;
    const form = trackedFormRef.current;
    if (form) initialFormSnapshot.current = formSnapshot(form);
    onDirtyChange?.(false);
    onSaved?.();
  }, [onDirtyChange, onSaved, state, trackedFormRef]);

  useEffect(() => {
    if (!fieldErrors) return;
    const firstInvalid = trackedFormRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (!firstInvalid) return;
    firstInvalid.focus();
    firstInvalid.scrollIntoView({ block: 'center' });
  }, [fieldErrors, trackedFormRef]);

  function onChange(event: ChangeEvent<HTMLFormElement>) {
    if (!onDirtyChange) return;
    const currentSnapshot = formSnapshot(event.currentTarget);
    const initialSnapshot = initialFormSnapshot.current;
    if (initialSnapshot === null) {
      initialFormSnapshot.current = currentSnapshot;
      return;
    }
    onDirtyChange(currentSnapshot !== initialSnapshot);
  }

  return (
    <form
      id={formId}
      onChange={onChange}
      ref={trackedFormRef}
      className={compactSections ? 'space-y-0' : 'space-y-5'}
      method="post"
      onSubmit={onSubmit}
    >
      <Group
        compact={compactSections}
        title={ptBR.inventory.groups.identification}
      >
        <Field
          defaultValue={product?.brand}
          disabled={fieldsDisabled}
          error={fieldErrors?.brand?.[0]}
          label={ptBR.inventory.fields.brand}
          name="brand"
          required
        />
        <Field
          defaultValue={product?.model}
          disabled={fieldsDisabled}
          error={fieldErrors?.model?.[0]}
          label={ptBR.inventory.fields.model}
          name="model"
          required
        />
        <Field
          defaultValue={product?.version}
          disabled={fieldsDisabled}
          error={fieldErrors?.version?.[0]}
          label={ptBR.inventory.fields.version}
          name="version"
        />
        <Field
          defaultValue={product?.year}
          disabled={fieldsDisabled}
          error={fieldErrors?.year?.[0]}
          inputMode="numeric"
          label={ptBR.inventory.fields.year}
          max={2100}
          min={2000}
          name="year"
          step={1}
          type="number"
        />
      </Group>

      <Group
        compact={compactSections}
        title={ptBR.inventory.groups.performance}
      >
        <Field
          defaultValue={product?.power_w}
          disabled={fieldsDisabled}
          error={fieldErrors?.power_w?.[0]}
          inputMode="numeric"
          label={ptBR.inventory.fields.power}
          min={1}
          name="power_w"
          step={1}
          type="number"
        />
        <Field
          defaultValue={product?.top_speed_kmh}
          disabled={fieldsDisabled}
          error={fieldErrors?.top_speed_kmh?.[0]}
          inputMode="numeric"
          label={ptBR.inventory.fields.topSpeed}
          min={1}
          name="top_speed_kmh"
          step={1}
          type="number"
        />
        <Field
          defaultValue={product?.range_km}
          disabled={fieldsDisabled}
          error={fieldErrors?.range_km?.[0]}
          inputMode="numeric"
          label={ptBR.inventory.fields.range}
          min={1}
          name="range_km"
          step={1}
          type="number"
        />
      </Group>

      <Group compact={compactSections} title={ptBR.inventory.groups.battery}>
        <Field
          defaultValue={product?.battery_voltage_v}
          disabled={fieldsDisabled}
          error={fieldErrors?.battery_voltage_v?.[0]}
          inputMode="decimal"
          label={ptBR.inventory.fields.batteryVoltage}
          min={0.1}
          name="battery_voltage_v"
          step={0.1}
          type="number"
        />
        <Field
          defaultValue={product?.battery_capacity_ah}
          disabled={fieldsDisabled}
          error={fieldErrors?.battery_capacity_ah?.[0]}
          inputMode="decimal"
          label={ptBR.inventory.fields.batteryCapacity}
          min={0.1}
          name="battery_capacity_ah"
          step={0.1}
          type="number"
        />
        <Field
          defaultValue={product?.battery_type}
          disabled={fieldsDisabled}
          error={fieldErrors?.battery_type?.[0]}
          label={ptBR.inventory.fields.batteryType}
          name="battery_type"
        />
        <Field
          defaultValue={product?.charge_time}
          disabled={fieldsDisabled}
          error={fieldErrors?.charge_time?.[0]}
          label={ptBR.inventory.fields.chargeTime}
          name="charge_time"
        />
        <div className="space-y-2">
          <Label htmlFor="battery_removable">
            {ptBR.inventory.fields.batteryRemovable}
          </Label>
          <select
            {...fieldErrorProps('battery_removable', fieldErrors)}
            className="flex h-10 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio disabled:cursor-not-allowed disabled:opacity-50"
            defaultValue={removableValue}
            disabled={fieldsDisabled}
            id="battery_removable"
            name="battery_removable"
          >
            <option value="">{ptBR.inventory.fields.batteryNotInformed}</option>
            <option value="true">{ptBR.inventory.fields.yes}</option>
            <option value="false">{ptBR.inventory.fields.no}</option>
          </select>
          <FieldError fieldErrors={fieldErrors} fieldName="battery_removable" />
        </div>
      </Group>

      <Group
        compact={compactSections}
        title={ptBR.inventory.groups.construction}
      >
        <Field
          defaultValue={product?.wheel_size}
          disabled={fieldsDisabled}
          error={fieldErrors?.wheel_size?.[0]}
          label={ptBR.inventory.fields.wheelSize}
          name="wheel_size"
        />
        <Field
          defaultValue={product?.brakes}
          disabled={fieldsDisabled}
          error={fieldErrors?.brakes?.[0]}
          label={ptBR.inventory.fields.brakes}
          name="brakes"
        />
        <Field
          defaultValue={product?.suspension}
          disabled={fieldsDisabled}
          error={fieldErrors?.suspension?.[0]}
          label={ptBR.inventory.fields.suspension}
          name="suspension"
        />
        <Field
          defaultValue={product?.dashboard}
          disabled={fieldsDisabled}
          error={fieldErrors?.dashboard?.[0]}
          label={ptBR.inventory.fields.dashboard}
          name="dashboard"
        />
      </Group>

      <Group
        compact={compactSections}
        title={ptBR.inventory.groups.includedItems}
      >
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="included_items">
            {ptBR.inventory.fields.includedItems}
          </Label>
          <textarea
            className="min-h-28 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio disabled:cursor-not-allowed disabled:opacity-50"
            defaultValue={product?.included_items.join('\n') ?? ''}
            disabled={fieldsDisabled}
            id="included_items"
            name="included_items"
            {...fieldErrorProps('included_items', fieldErrors)}
          />
          <FieldError fieldErrors={fieldErrors} fieldName="included_items" />
        </div>
      </Group>

      <Group
        compact={compactSections}
        title={ptBR.inventory.groups.descriptionVideo}
      >
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">
            {ptBR.inventory.fields.description}
          </Label>
          <textarea
            className="min-h-32 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio disabled:cursor-not-allowed disabled:opacity-50"
            defaultValue={product?.description ?? ''}
            disabled={fieldsDisabled}
            id="description"
            name="description"
            {...fieldErrorProps('description', fieldErrors)}
          />
          <FieldError fieldErrors={fieldErrors} fieldName="description" />
        </div>
        <Field
          defaultValue={product?.video_url}
          disabled={fieldsDisabled}
          error={fieldErrors?.video_url?.[0]}
          label={ptBR.inventory.fields.videoUrl}
          name="video_url"
          type="url"
        />
      </Group>

      <Group
        compact={compactSections}
        compactLast={compactSections}
        title={ptBR.inventory.groups.pricePayment}
      >
        {hidePrice ? null : (
          <div className="space-y-2">
            <Label htmlFor="price">{ptBR.inventory.fields.price}</Label>
            <Input
              {...fieldErrorProps('price', fieldErrors)}
              defaultValue={
                product?.price === null || product?.price === undefined
                  ? ''
                  : formatCurrencyBRL(product.price)
              }
              disabled={!editable || !canEditPrice}
              id="price"
              inputMode="decimal"
              name="price"
              type="text"
            />
            <FieldError fieldErrors={fieldErrors} fieldName="price" />
            {!canEditPrice ? (
              <p className="text-xs text-texto2">
                {ptBR.inventory.pricePermissionHint}
              </p>
            ) : null}
          </div>
        )}
        <Field
          defaultValue={product?.default_payment_condition}
          disabled={fieldsDisabled}
          error={fieldErrors?.default_payment_condition?.[0]}
          label={ptBR.inventory.fields.defaultPaymentCondition}
          name="default_payment_condition"
        />
        <div className="flex items-center gap-2 sm:col-span-2">
          <Checkbox
            defaultChecked={product?.active ?? true}
            disabled={fieldsDisabled}
            id="active"
            name="active"
            value="true"
          />
          <Label htmlFor="active">{ptBR.inventory.fields.active}</Label>
        </div>
      </Group>
      <div className={`space-y-2 ${compactSections ? 'pt-4' : ''}`}>
        {showActions && editable ? (
          <Button disabled={pending} type="submit">
            {pending ? ptBR.inventory.saving : ptBR.inventory.save}
          </Button>
        ) : null}
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.inventory.saved}
        />
      </div>
    </form>
  );
}
