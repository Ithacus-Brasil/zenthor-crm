'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { formatDateBR as formatDate } from '@zenthor/core';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { FormFooter } from '@/components/app/form-footer';
import { UnsavedChangesGuard } from '@/components/app/unsaved-changes-guard';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Toggle } from '@/components/ui/toggle';
import {
  addHolidayAction,
  removeHolidayAction,
  saveStoreSettingsAction,
} from '@/app/(app)/ajustes/actions';
import type { FormActionState } from '@/lib/forms';
import type { StoreInfoInput } from '@/lib/settings/schemas';
import { ptBR } from '@/lib/i18n/pt-BR';
import { useFormAction } from '@/components/forms/use-form-action';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';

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

type OpeningHourField = 'opens_at' | 'closes_at';
type FieldErrors = NonNullable<FormActionState>['fieldErrors'];
type TimeValues = Record<number, Record<OpeningHourField, string>>;

function formSnapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form).entries()));
}

function OpeningHoursRow({
  editable,
  errors,
  hour,
  onOpenChange,
  onTimeChange,
  open,
  times,
}: {
  editable: boolean;
  errors: FieldErrors;
  hour: OpeningHour;
  onOpenChange: (weekday: number, open: boolean) => void;
  onTimeChange: (
    weekday: number,
    field: OpeningHourField,
    value: string,
  ) => void;
  open: boolean;
  times: Record<OpeningHourField, string>;
}) {
  const weekday = ptBR.settings.store.weekdays[hour.weekday];

  return (
    <TableRow>
      <TableCell className="whitespace-nowrap font-medium">{weekday}</TableCell>
      <TableCell>
        <input
          name={`weekday_${hour.weekday}`}
          type="hidden"
          value={hour.weekday}
        />
        <input
          name={`closed_${hour.weekday}`}
          type="hidden"
          value={open ? '' : 'on'}
        />
        {/* The positioned wrapper keeps Radix's hidden form input inside the
            row so it cannot add a scrollbar to the table. */}
        <div className="relative flex items-center">
          <Toggle
            aria-label={`${ptBR.settings.store.openColumn}: ${weekday}`}
            checked={open}
            disabled={!editable}
            onCheckedChange={(checked) => onOpenChange(hour.weekday, checked)}
          />
        </div>
      </TableCell>
      {(['opens_at', 'closes_at'] as const).map((field) => {
        const label =
          field === 'opens_at'
            ? ptBR.settings.store.opensAt
            : ptBR.settings.store.closesAt;
        const name = `${field}_${hour.weekday}`;
        const error = errors?.[name]?.[0];
        const errorId = `${name}-error`;

        return (
          <TableCell className="align-top" key={field}>
            {open ? (
              <>
                <Input
                  aria-describedby={error ? errorId : undefined}
                  aria-invalid={error ? true : undefined}
                  aria-label={`${weekday} · ${label}`}
                  disabled={!editable}
                  id={name}
                  name={name}
                  onChange={(event) =>
                    onTimeChange(hour.weekday, field, event.target.value)
                  }
                  required
                  step="60"
                  type="time"
                  value={times[field]}
                />
                {error ? (
                  <p
                    className="mt-1 text-meta text-alerta"
                    id={errorId}
                    role="alert"
                  >
                    {error}
                  </p>
                ) : null}
              </>
            ) : (
              <Input
                aria-label={`${weekday} · ${label}`}
                disabled
                id={name}
                type="text"
                value="—"
              />
            )}
          </TableCell>
        );
      })}
    </TableRow>
  );
}

type StoreSettingsFormProps = {
  store: StoreFormValues;
  hours: OpeningHour[];
  editable: boolean;
  /**
   * Content rendered after the store form and before its sticky footer (the
   * holidays panel), so the footer stays pinned for the whole page.
   */
  after?: ReactNode;
};

const storeSettingsFormId = 'store-settings-form';

export function StoreSettingsForm(props: StoreSettingsFormProps) {
  const [resetKey, setResetKey] = useState(0);

  return (
    <StoreSettingsFormContent
      {...props}
      key={resetKey}
      onCancel={() => setResetKey((current) => current + 1)}
    />
  );
}

function StoreSettingsFormContent({
  after,
  store,
  hours,
  editable,
  onCancel,
}: StoreSettingsFormProps & { onCancel: () => void }) {
  const router = useRouter();
  const [state, onSubmit, isPending] = useFormAction(saveStoreSettingsAction);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const initialFormSnapshot = useRef<string | null>(null);
  const [openDays, setOpenDays] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(hours.map((hour) => [hour.weekday, !hour.closed])),
  );
  const [timeValues, setTimeValues] = useState<TimeValues>(() =>
    Object.fromEntries(
      hours.map((hour) => [
        hour.weekday,
        {
          opens_at: hour.opens_at?.slice(0, 5) ?? '',
          closes_at: hour.closes_at?.slice(0, 5) ?? '',
        },
      ]),
    ),
  );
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
  const fieldErrors = state?.fieldErrors;

  useEffect(() => {
    if (formRef.current) {
      initialFormSnapshot.current = formSnapshot(formRef.current);
    }
  }, []);

  useEffect(() => {
    const form = formRef.current;
    if (!form || initialFormSnapshot.current === null) return;
    setDirty(formSnapshot(form) !== initialFormSnapshot.current);
  }, [openDays, timeValues]);

  useEffect(() => {
    if (!state?.ok) return;
    const form = formRef.current;
    if (form) initialFormSnapshot.current = formSnapshot(form);
    setDirty(false);
    router.refresh();
  }, [router, state]);

  function handleChange(event: ChangeEvent<HTMLFormElement>) {
    const initialSnapshot = initialFormSnapshot.current;
    if (initialSnapshot === null) return;
    setDirty(formSnapshot(event.currentTarget) !== initialSnapshot);
  }

  function handleOpenChange(weekday: number, open: boolean) {
    setOpenDays((current) => ({ ...current, [weekday]: open }));
  }

  function handleTimeChange(
    weekday: number,
    field: OpeningHourField,
    value: string,
  ) {
    setTimeValues((current) => {
      const currentDay = current[weekday] ?? {
        opens_at: '',
        closes_at: '',
      };

      return {
        ...current,
        [weekday]: { ...currentDay, [field]: value },
      };
    });
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-4"
        id={storeSettingsFormId}
        method="post"
        noValidate
        onChange={handleChange}
        onSubmit={onSubmit}
        ref={formRef}
      >
        <Card>
          <CardHeader>
            <CardTitle>{ptBR.settings.store.information}</CardTitle>
            <CardDescription>
              {ptBR.settings.store.informationDescription}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="form-grid">
              {fields.map((field) => (
                <Field
                  error={fieldErrors?.[field.name]?.[0]}
                  key={field.name}
                  label={field.label}
                  required={'required' in field && field.required}
                >
                  <Input
                    defaultValue={store[field.name] ?? ''}
                    disabled={!editable}
                    id={`store-${field.name}`}
                    name={field.name}
                    type={field.type}
                  />
                </Field>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{ptBR.settings.store.openingHours}</CardTitle>
            <CardDescription>
              {ptBR.settings.store.openingHoursDescription}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table
              className="min-w-max"
              containerClassName="rounded-t-none rounded-b-card border-0 border-t bg-transparent"
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{ptBR.settings.store.weekdayColumn}</TableHead>
                  <TableHead>{ptBR.settings.store.openColumn}</TableHead>
                  <TableHead>{ptBR.settings.store.opensAt}</TableHead>
                  <TableHead>{ptBR.settings.store.closesAt}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {hours.map((hour) => (
                  <OpeningHoursRow
                    editable={editable}
                    errors={fieldErrors}
                    hour={hour}
                    key={hour.weekday}
                    onOpenChange={handleOpenChange}
                    onTimeChange={handleTimeChange}
                    open={openDays[hour.weekday] ?? !hour.closed}
                    times={
                      timeValues[hour.weekday] ?? {
                        opens_at: '',
                        closes_at: '',
                      }
                    }
                  />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.settings.store.saved}
        />
      </form>
      {after}
      <FormFooter
        cancelHref="/ajustes/loja"
        className="settings-footer-bleed"
        dirty={dirty}
        form={storeSettingsFormId}
        onCancel={onCancel}
        pending={isPending}
        submitLabel={ptBR.settings.store.save}
        visible={editable}
      />
      <UnsavedChangesGuard dirty={editable && dirty} />
    </div>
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
          className="text-alerta hover:bg-alerta-fundo active:bg-alerta-fundo-active"
          disabled={isPending}
          iconOnly={Trash2}
          size="sm"
          type="submit"
          variant="ghost"
        />
      </form>
      <SettingsActionMessage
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
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.settings.store.holidays}</CardTitle>
        <CardDescription>
          {ptBR.settings.store.holidaysDescription}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {holidays.length > 0 ? (
          <ul className="divide-y divide-fio rounded-card border border-fio">
            {holidays.map((holiday) => (
              <li
                className="flex min-h-13 items-center justify-between gap-4 px-4 py-2"
                key={holiday.id}
              >
                <div className="min-w-0">
                  <time
                    className="text-label text-marinho"
                    dateTime={holiday.date}
                  >
                    {formatDate(`${holiday.date}T12:00:00Z`)}
                  </time>
                  <p className="truncate text-section-subtitle">
                    {holiday.label}
                  </p>
                </div>
                {editable ? <RemoveHolidayButton holiday={holiday} /> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            className="rounded-card border border-fio"
            description={ptBR.settings.store.noHolidaysDescription}
            icon={CalendarOff}
            size="compact"
            title={ptBR.settings.store.noHolidays}
          />
        )}
        {editable ? (
          <form
            className="flex flex-wrap items-end gap-4"
            method="post"
            onSubmit={onSubmit}
          >
            <Field
              className="w-48"
              label={ptBR.settings.store.holidayDate}
              required
            >
              <Input id="holiday-date" name="date" type="date" />
            </Field>
            <Field
              className="min-w-48 flex-1"
              label={ptBR.settings.store.holidayDescription}
              required
            >
              <Input id="holiday-description" name="label" type="text" />
            </Field>
            <Button
              disabled={isPending}
              iconLeft={Plus}
              loading={isPending}
              type="submit"
              variant="secondary"
            >
              {ptBR.settings.store.addHoliday}
            </Button>
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.settings.store.holidayAdded}
            />
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
