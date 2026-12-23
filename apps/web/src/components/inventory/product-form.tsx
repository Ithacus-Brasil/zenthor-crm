'use client';

import { formatCurrencyBRL } from '@zenthor/core';
import type { Tables } from '@zenthor/db';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode, RefObject } from 'react';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Field as FormField, FormGrid } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFormAction } from '@/components/forms/use-form-action';
import {
  createProductAction,
  updateProductAction,
} from '@/app/(app)/estoque/actions';
import { PRODUCT_SPEC_FIELDS_MARKER } from '@/lib/inventory/schemas';
import { notify } from '@/lib/notify';
import type { FormActionState } from '@/lib/forms';
import { ptBR } from '@/lib/i18n/pt-BR';

type Product = Tables<'products'>;
type ProductFieldErrors = NonNullable<FormActionState>['fieldErrors'];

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
  unit,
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
  unit?: string;
}) {
  const errorId = `${name}-error`;

  return (
    <div className="space-y-1.5">
      <Label className="block" htmlFor={name}>
        {label}
        {unit ? <span className="sr-only"> ({unit})</span> : null}
        {required ? (
          <span aria-hidden="true" className="text-alerta">
            {' '}
            *
          </span>
        ) : null}
      </Label>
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
        suffix={unit}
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
  createLayout = false,
}: Readonly<{
  title: string;
  children: ReactNode;
  compact?: boolean;
  compactLast?: boolean;
  createLayout?: boolean;
}>) {
  if (compact) {
    return (
      <section
        className={
          createLayout
            ? 'space-y-3'
            : compactLast
              ? 'space-y-3 pb-0 pt-2 first:pt-0'
              : 'space-y-3 border-b border-fio py-2 first:pt-0'
        }
      >
        <h2
          className={
            createLayout
              ? 'text-label text-texto2'
              : 'text-section-title font-semibold text-marinho'
          }
        >
          {title}
        </h2>
        {createLayout ? (
          <FormGrid>{children}</FormGrid>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">{children}</div>
        )}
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
  createLayout = false,
  formRef,
  hidePrice = false,
  activeControl = 'inline',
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
  createLayout?: boolean;
  formRef?: RefObject<HTMLFormElement | null>;
  hidePrice?: boolean;
  activeControl?: 'inline' | 'external';
  onPendingChange?: (pending: boolean) => void;
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  formId?: string;
  showActions?: boolean;
}) {
  const action = product
    ? updateProductAction.bind(null, product.id)
    : createProductAction;
  const [state, submitAction, pending] = useFormAction(action);
  const [clientFieldErrors, setClientFieldErrors] =
    useState<ProductFieldErrors>();
  const clientInvalidInputRef = useRef<HTMLInputElement | null>(null);
  const fieldErrors = useMemo(
    () =>
      clientFieldErrors
        ? { ...state?.fieldErrors, ...clientFieldErrors }
        : state?.fieldErrors,
    [clientFieldErrors, state?.fieldErrors],
  );
  const internalFormRef = useRef<HTMLFormElement>(null);
  const initialFormSnapshot = useRef<string | null>(null);
  const trackedFormRef = formRef ?? internalFormRef;
  const fieldsDisabled = !editable;
  const [price, setPrice] = useState(
    product?.price === null || product?.price === undefined
      ? ''
      : formatCurrencyBRL(product.price),
  );
  const removableValue =
    product?.battery_removable === null ||
    product?.battery_removable === undefined
      ? ''
      : String(product.battery_removable);
  const bluetoothValue =
    product?.has_bluetooth === null || product?.has_bluetooth === undefined
      ? ''
      : String(product.has_bluetooth);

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
    const firstInvalid =
      clientInvalidInputRef.current ??
      trackedFormRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
    clientInvalidInputRef.current = null;
    if (!firstInvalid) return;
    firstInvalid.focus();
    firstInvalid.scrollIntoView({ block: 'center' });
  }, [fieldErrors, trackedFormRef]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const invalidInputs = Array.from(
      event.currentTarget.querySelectorAll<HTMLInputElement>('input'),
    ).filter((input) => input.validity.badInput);

    if (invalidInputs.length > 0) {
      event.preventDefault();
      const message = ptBR.inventory.validation.invalidNumber;
      const invalidFieldErrors: NonNullable<ProductFieldErrors> = {};

      for (const input of invalidInputs) {
        if (input.name) invalidFieldErrors[input.name] = [message];
      }

      clientInvalidInputRef.current = invalidInputs[0] ?? null;
      setClientFieldErrors(invalidFieldErrors);
      notify.error(message);
      return;
    }

    clientInvalidInputRef.current = null;
    setClientFieldErrors(undefined);
    submitAction(event);
  }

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

  const includedItemsField = (
    <div className="space-y-1.5 sm:col-span-2">
      <Label className="block" htmlFor="included_items">
        {createLayout
          ? ptBR.inventory.groups.includedItems
          : ptBR.inventory.fields.includedItems}
      </Label>
      <Textarea
        className="min-h-28"
        defaultValue={product?.included_items.join('\n') ?? ''}
        disabled={fieldsDisabled}
        id="included_items"
        name="included_items"
        {...fieldErrorProps('included_items', fieldErrors)}
        aria-describedby={
          [
            createLayout ? 'included_items-helper' : null,
            fieldErrors?.included_items?.[0] ? 'included_items-error' : null,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      />
      {createLayout ? (
        <p className="text-meta" id="included_items-helper">
          {ptBR.inventory.fields.includedItems}
        </p>
      ) : null}
      <FieldError fieldErrors={fieldErrors} fieldName="included_items" />
    </div>
  );
  const featuresField = (
    <div className="space-y-1.5 sm:col-span-2">
      <Label className="block" htmlFor="features">
        {ptBR.inventory.fields.features}
      </Label>
      <Textarea
        className="min-h-28"
        defaultValue={product?.features?.join('\n') ?? ''}
        disabled={fieldsDisabled}
        id="features"
        name="features"
        {...fieldErrorProps('features', fieldErrors)}
        aria-describedby={
          [
            'features-helper',
            fieldErrors?.features?.[0] ? 'features-error' : null,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      />
      <p className="text-meta" id="features-helper">
        {ptBR.inventory.fields.featuresHelper}
      </p>
      <FieldError fieldErrors={fieldErrors} fieldName="features" />
    </div>
  );
  const descriptionField = (
    <div className="space-y-1.5 sm:col-span-2">
      <Label className="block" htmlFor="description">
        {ptBR.inventory.fields.description}
      </Label>
      <Textarea
        className="min-h-32"
        defaultValue={product?.description ?? ''}
        disabled={fieldsDisabled}
        id="description"
        name="description"
        {...fieldErrorProps('description', fieldErrors)}
      />
      <FieldError fieldErrors={fieldErrors} fieldName="description" />
    </div>
  );
  const videoField = (
    <Field
      defaultValue={product?.video_url}
      disabled={fieldsDisabled}
      error={fieldErrors?.video_url?.[0]}
      label={ptBR.inventory.fields.videoUrl}
      name="video_url"
      type="url"
    />
  );
  const technicalFields = (
    <>
      <Group
        compact={createLayout || compactSections}
        createLayout={createLayout}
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
        compact={createLayout || compactSections}
        createLayout={createLayout}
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
          unit={ptBR.inventory.units.power}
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
          unit={ptBR.inventory.units.speed}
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
          unit={ptBR.inventory.units.range}
          step={1}
          type="number"
        />
        <Field
          defaultValue={product?.charge_cost_brl}
          disabled={fieldsDisabled}
          error={fieldErrors?.charge_cost_brl?.[0]}
          inputMode="decimal"
          label={ptBR.inventory.fields.chargeCost}
          max={999999.99}
          min={0}
          name="charge_cost_brl"
          step={0.01}
          type="number"
        />
        <Field
          defaultValue={product?.max_load_kg}
          disabled={fieldsDisabled}
          error={fieldErrors?.max_load_kg?.[0]}
          inputMode="numeric"
          label={ptBR.inventory.fields.maxLoad}
          min={1}
          name="max_load_kg"
          unit={ptBR.inventory.units.load}
          step={1}
          type="number"
        />
      </Group>

      <Group
        compact={createLayout || compactSections}
        createLayout={createLayout}
        title={ptBR.inventory.groups.battery}
      >
        <Field
          defaultValue={product?.battery_voltage_v}
          disabled={fieldsDisabled}
          error={fieldErrors?.battery_voltage_v?.[0]}
          inputMode="decimal"
          label={ptBR.inventory.fields.batteryVoltage}
          min={0.1}
          name="battery_voltage_v"
          unit={ptBR.inventory.units.voltage}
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
          unit={ptBR.inventory.units.capacity}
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
        <Select
          defaultValue={removableValue || 'none'}
          disabled={fieldsDisabled}
          name="battery_removable"
        >
          <FormField
            error={fieldErrors?.battery_removable?.[0]}
            label={ptBR.inventory.fields.batteryRemovable}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={ptBR.inventory.fields.batteryNotInformed}
              />
            </SelectTrigger>
          </FormField>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.inventory.fields.batteryNotInformed}
            </SelectItem>
            <SelectItem value="true">{ptBR.inventory.fields.yes}</SelectItem>
            <SelectItem value="false">{ptBR.inventory.fields.no}</SelectItem>
          </SelectContent>
        </Select>
      </Group>

      <Group
        compact={createLayout || compactSections}
        createLayout={createLayout}
        title={
          createLayout
            ? ptBR.inventory.groups.wheelsFinish
            : ptBR.inventory.groups.construction
        }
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
        <Field
          defaultValue={product?.ip_rating}
          disabled={fieldsDisabled}
          error={fieldErrors?.ip_rating?.[0]}
          label={ptBR.inventory.fields.ipRating}
          name="ip_rating"
        />
        <Select
          defaultValue={bluetoothValue || 'none'}
          disabled={fieldsDisabled}
          name="has_bluetooth"
        >
          <FormField
            error={fieldErrors?.has_bluetooth?.[0]}
            label={ptBR.inventory.fields.hasBluetooth}
          >
            <SelectTrigger>
              <SelectValue
                placeholder={ptBR.inventory.fields.batteryNotInformed}
              />
            </SelectTrigger>
          </FormField>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.inventory.fields.batteryNotInformed}
            </SelectItem>
            <SelectItem value="true">{ptBR.inventory.fields.yes}</SelectItem>
            <SelectItem value="false">{ptBR.inventory.fields.no}</SelectItem>
          </SelectContent>
        </Select>
      </Group>

      {createLayout ? (
        <Group compact createLayout title={ptBR.inventory.groups.description}>
          {includedItemsField}
          {featuresField}
          {descriptionField}
          {videoField}
        </Group>
      ) : (
        <>
          <Group
            compact={compactSections}
            title={ptBR.inventory.groups.includedItems}
          >
            {includedItemsField}
            {featuresField}
          </Group>
          <Group
            compact={compactSections}
            title={ptBR.inventory.groups.descriptionVideo}
          >
            {descriptionField}
            {videoField}
          </Group>
        </>
      )}
    </>
  );
  const paymentFields = (
    <>
      {hidePrice || (createLayout && !canEditPrice) ? null : (
        <FormField
          error={fieldErrors?.price?.[0]}
          label={ptBR.inventory.fields.price}
          required={createLayout && canEditPrice}
        >
          <CurrencyInput
            disabled={!editable || !canEditPrice}
            id="price"
            name="price"
            onValueChange={setPrice}
            value={price}
          />
        </FormField>
      )}
      {!createLayout && !canEditPrice && !hidePrice ? (
        <p className="text-size-caption text-texto2 sm:col-span-2">
          {ptBR.inventory.pricePermissionHint}
        </p>
      ) : null}
      <Field
        defaultValue={product?.default_payment_condition}
        disabled={fieldsDisabled}
        error={fieldErrors?.default_payment_condition?.[0]}
        label={ptBR.inventory.fields.defaultPaymentCondition}
        name="default_payment_condition"
      />
      <div className="flex items-center gap-2 sm:col-span-2">
        <Checkbox
          defaultChecked={product?.accepts_financing ?? false}
          disabled={fieldsDisabled}
          id="accepts_financing"
          name="accepts_financing"
          value="true"
        />
        <Label htmlFor="accepts_financing">
          {ptBR.inventory.fields.acceptsFinancing}
        </Label>
      </div>
      {activeControl === 'inline' ? (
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
      ) : null}
    </>
  );

  return (
    <form
      id={formId}
      onChange={onChange}
      ref={trackedFormRef}
      className={
        createLayout ? 'space-y-6' : compactSections ? 'space-y-0' : 'space-y-5'
      }
      method="post"
      noValidate
      onSubmit={handleSubmit}
    >
      <input name={PRODUCT_SPEC_FIELDS_MARKER} type="hidden" value="1" />
      {createLayout ? (
        <Card>
          <CardHeader>
            <CardTitle>{ptBR.inventory.groups.technicalSheet}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">{technicalFields}</CardContent>
        </Card>
      ) : (
        technicalFields
      )}
      {createLayout ? (
        <Card>
          <CardHeader>
            <CardTitle>{ptBR.inventory.groups.pricePayment}</CardTitle>
          </CardHeader>
          <CardContent>
            <FormGrid>{paymentFields}</FormGrid>
          </CardContent>
        </Card>
      ) : (
        <Group
          compact={compactSections}
          compactLast={compactSections}
          title={ptBR.inventory.groups.pricePayment}
        >
          {paymentFields}
        </Group>
      )}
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
