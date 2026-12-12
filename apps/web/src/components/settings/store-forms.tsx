'use client';

import { formatDateBR as formatDate } from '@zenthor/core';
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
import { SettingsLabel as Label } from '@/components/settings/settings-label';
import {
  addHolidayAction,
  removeHolidayAction,
  saveOpeningHoursAction,
  saveStoreInfoAction,
} from '@/app/(app)/ajustes/actions';
import type { StoreInfoInput } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { FormActionState } from '@/lib/forms';
import { useFormAction } from '@/components/forms/use-form-action';

type StoreFormValues = Pick<
  StoreInfoInput,
  'store_name' | 'legal_name' | 'address' | 'map_link' | 'phone'
>;

type OpeningHour = {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  closed: boolean;
};

type Holiday = {
  id: string;
  date: string;
  label: string;
};

function ActionMessage({
  state,
  successMessage,
}: {
  state: FormActionState;
  successMessage: string;
}) {
  if (state?.ok) {
    return (
      <p aria-live="polite" className="text-sm text-marinho">
        {successMessage}
      </p>
    );
  }

  if (state?.error) {
    return (
      <p aria-live="polite" className="text-sm text-alerta bg-alerta/8">
        {state.error}
      </p>
    );
  }

  return null;
}

export function StoreInfoForm({
  store,
  editable,
}: {
  store: StoreFormValues;
  editable: boolean;
}) {
  const [state, onSubmit, isPending] = useFormAction(saveStoreInfoAction);
  const fields = [
    {
      name: 'store_name',
      label: ptBR.settings.store.fields.storeName,
      type: 'text',
      required: true,
    },
    {
      name: 'legal_name',
      label: ptBR.settings.store.fields.legalName,
      type: 'text',
    },
    {
      name: 'address',
      label: ptBR.settings.store.fields.address,
      type: 'text',
    },
    {
      name: 'map_link',
      label: ptBR.settings.store.fields.mapLink,
      type: 'url',
    },
    {
      name: 'phone',
      label: ptBR.settings.store.fields.phone,
      type: 'tel',
    },
  ] as const;

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.store.information}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.store.informationDescription}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" method="post" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <div className="flex flex-col gap-2" key={field.name}>
                <Label htmlFor={`store-${field.name}`}>{field.label}</Label>
                <Input
                  defaultValue={store[field.name] ?? ''}
                  disabled={!editable}
                  id={`store-${field.name}`}
                  name={field.name}
                  required={'required' in field && field.required}
                  type={field.type}
                />
              </div>
            ))}
          </div>
          {editable ? (
            <Button disabled={isPending} type="submit">
              {isPending
                ? ptBR.settings.store.pending
                : ptBR.settings.store.save}
            </Button>
          ) : null}
          <ActionMessage
            state={state}
            successMessage={ptBR.settings.store.saved}
          />
        </form>
      </CardContent>
    </Card>
  );
}

export function OpeningHoursForm({
  hours,
  editable,
}: {
  hours: OpeningHour[];
  editable: boolean;
}) {
  const [state, onSubmit, isPending] = useFormAction(saveOpeningHoursAction);

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.store.openingHours}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.store.openingHoursDescription}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" method="post" onSubmit={onSubmit}>
          <div className="divide-y divide-fio">
            {hours.map((hour) => (
              <fieldset
                className="grid gap-3 py-4 sm:grid-cols-[minmax(10rem,1fr)_auto_1fr_1fr]"
                key={hour.weekday}
              >
                <legend className="sr-only">
                  {ptBR.settings.store.weekdays[hour.weekday]}
                </legend>
                <input
                  name={`weekday_${hour.weekday}`}
                  type="hidden"
                  value={hour.weekday}
                />
                <span className="text-[13px] font-medium text-marinho">
                  {ptBR.settings.store.weekdays[hour.weekday]}
                </span>
                <div className="flex items-center gap-2">
                  <Checkbox
                    defaultChecked={hour.closed}
                    disabled={!editable}
                    id={`closed-${hour.weekday}`}
                    name={`closed_${hour.weekday}`}
                    value="true"
                  />
                  <Label htmlFor={`closed-${hour.weekday}`}>
                    {ptBR.settings.store.closed}
                  </Label>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`opens-${hour.weekday}`}>
                    {ptBR.settings.store.opensAt}
                  </Label>
                  <Input
                    defaultValue={hour.opens_at?.slice(0, 5) ?? ''}
                    disabled={!editable}
                    id={`opens-${hour.weekday}`}
                    name={`opens_at_${hour.weekday}`}
                    step="60"
                    type="time"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={`closes-${hour.weekday}`}>
                    {ptBR.settings.store.closesAt}
                  </Label>
                  <Input
                    defaultValue={hour.closes_at?.slice(0, 5) ?? ''}
                    disabled={!editable}
                    id={`closes-${hour.weekday}`}
                    name={`closes_at_${hour.weekday}`}
                    step="60"
                    type="time"
                  />
                </div>
              </fieldset>
            ))}
          </div>
          {editable ? (
            <Button disabled={isPending} type="submit">
              {isPending
                ? ptBR.settings.store.pending
                : ptBR.settings.store.save}
            </Button>
          ) : null}
          <ActionMessage
            state={state}
            successMessage={ptBR.settings.store.saved}
          />
        </form>
      </CardContent>
    </Card>
  );
}

function RemoveHolidayButton({ holiday }: { holiday: Holiday }) {
  const [state, onSubmit, isPending] = useFormAction(
    removeHolidayAction.bind(null, holiday.id),
  );

  return (
    <div className="flex flex-col items-end gap-1">
      <form method="post" onSubmit={onSubmit}>
        <Button
          aria-label={`${ptBR.settings.store.removeHoliday}: ${holiday.label}`}
          disabled={isPending}
          size="sm"
          type="submit"
          className="text-alerta"
          variant="secondary"
        >
          {ptBR.settings.store.removeHoliday}
        </Button>
      </form>
      <ActionMessage
        state={state}
        successMessage={ptBR.settings.store.holidayRemoved}
      />
    </div>
  );
}

export function HolidaysPanel({
  holidays,
  editable,
}: {
  holidays: Holiday[];
  editable: boolean;
}) {
  const [state, onSubmit, isPending] = useFormAction(addHolidayAction, {
    resetOnSuccess: true,
  });

  return (
    <Card className="rounded-card border-fio bg-branco">
      <CardHeader>
        <CardTitle className="text-[15px] font-semibold leading-[1.35]">
          {ptBR.settings.store.holidays}
        </CardTitle>
        <CardDescription className="text-[13px] text-texto2">
          {ptBR.settings.store.holidaysDescription}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {holidays.length > 0 ? (
          <ul className="divide-y divide-fio">
            {holidays.map((holiday) => (
              <li
                className="flex items-center justify-between gap-4 py-3"
                key={holiday.id}
              >
                <div>
                  <time dateTime={holiday.date}>
                    {formatDate(`${holiday.date}T12:00:00Z`)}
                  </time>
                  <p className="text-sm text-texto2">{holiday.label}</p>
                </div>
                {editable ? <RemoveHolidayButton holiday={holiday} /> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-texto2">
            {ptBR.settings.store.noHolidays}
          </p>
        )}
        {editable ? (
          <form
            className="grid items-end gap-4 border-t border-fio pt-5 sm:grid-cols-[1fr_2fr_auto]"
            method="post"
            onSubmit={onSubmit}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="holiday-date">
                {ptBR.settings.store.holidayDate}
              </Label>
              <Input id="holiday-date" name="date" required type="date" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="holiday-description">
                {ptBR.settings.store.holidayDescription}
              </Label>
              <Input
                id="holiday-description"
                name="label"
                required
                type="text"
              />
            </div>
            <Button disabled={isPending} type="submit">
              {isPending
                ? ptBR.settings.store.pending
                : ptBR.settings.store.addHoliday}
            </Button>
            <div className="sm:col-span-3">
              <ActionMessage
                state={state}
                successMessage={ptBR.settings.store.holidayAdded}
              />
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
