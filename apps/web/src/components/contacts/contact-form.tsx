'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { useFormAction } from '@/components/forms/use-form-action';
import type { FormActionState } from '@/lib/forms';
import { isTerminalPipelineStage } from '@/lib/contacts/stages';
import { ptBR } from '@/lib/i18n/pt-BR';

type SourceType = 'seeds' | 'nets' | 'spears';

export type ContactFormAction = (
  previousState: FormActionState,
  formData: FormData,
) => Promise<FormActionState>;

export type ContactFormProduct = {
  id: string;
  brand: string;
  model: string;
  version: string | null;
};

export type ContactFormStage = {
  id: string;
  name: string;
  system_kind: Database['public']['Enums']['stage_system_kind'] | null;
};

export type ContactFormProfile = {
  id: string;
  full_name: string;
};

export type ContactFormSourceDetail = {
  id: string;
  source_type: SourceType;
  label: string;
};

export type ContactFormTag = {
  id: string;
  name: string;
  color: string;
};

export type ContactFormInitialValues = {
  name?: string | null;
  phone_e164?: string | null;
  city?: string | null;
  model_interest_id?: string | null;
  source_type?: SourceType | null;
  source_detail_id?: string | null;
  notes?: string | null;
  opt_out?: boolean;
  stage_id?: string | null;
  assignee_user_id?: string | null;
};

function formSnapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(new FormData(form).entries()));
}

function FieldGroup({
  title,
  children,
}: Readonly<{ title: string; children: ReactNode }>) {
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

function productLabel(product: ContactFormProduct) {
  return [product.brand, product.model, product.version]
    .filter(Boolean)
    .join(' ');
}

export function ContactForm({
  action,
  initial,
  products,
  sourceDetails,
  stages,
  profiles,
  tags = [],
  canReassign = false,
  showWorkflowFields = false,
  showTags = false,
  editing = false,
  submitLabel = ptBR.contacts.fields.save,
  formId,
  showActions = true,
  onDirtyChange,
  onPendingChange,
  onSaved,
}: {
  action: ContactFormAction;
  initial?: ContactFormInitialValues;
  products: ContactFormProduct[];
  sourceDetails: ContactFormSourceDetail[];
  stages: ContactFormStage[];
  profiles: ContactFormProfile[];
  tags?: ContactFormTag[];
  canReassign?: boolean;
  showWorkflowFields?: boolean;
  showTags?: boolean;
  editing?: boolean;
  submitLabel?: string;
  formId?: string;
  showActions?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const initialFormSnapshot = useRef<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState(
    initial?.stage_id ?? 'none',
  );
  const selectedStage = stages.find((stage) => stage.id === selectedStageId);
  const selectableStages = stages.filter(
    (stage) => !isTerminalPipelineStage(stage.system_kind),
  );
  const [state, onSubmit, pending] = useFormAction(action);
  const fieldErrors = state?.fieldErrors;
  const [sourceType, setSourceType] = useState(initial?.source_type ?? 'none');
  const [sourceDetailId, setSourceDetailId] = useState(
    initial?.source_detail_id ?? 'none',
  );
  const activeSourceDetails =
    sourceType === 'none'
      ? []
      : sourceDetails.filter((detail) => detail.source_type === sourceType);
  const originalSnapshot = initial
    ? JSON.stringify({
        name: initial.name ?? null,
        phone_e164: initial.phone_e164 ?? null,
        city: initial.city ?? null,
        model_interest_id: initial.model_interest_id ?? null,
        source_type: initial.source_type ?? null,
        source_detail_id: initial.source_detail_id ?? null,
        notes: initial.notes ?? null,
        opt_out: initial.opt_out ?? false,
      })
    : null;

  useEffect(() => {
    onPendingChange?.(pending);
  }, [onPendingChange, pending]);

  useEffect(() => {
    if (!onDirtyChange) return;
    const form = formRef.current;
    if (form) initialFormSnapshot.current = formSnapshot(form);
  }, [onDirtyChange]);

  useEffect(() => {
    if (state?.ok) {
      const form = formRef.current;
      if (form) initialFormSnapshot.current = formSnapshot(form);
      onDirtyChange?.(false);
      onSaved?.();
      router.refresh();
    }
  }, [onDirtyChange, onSaved, router, state]);

  useEffect(() => {
    if (!fieldErrors) return;
    const firstInvalid = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (!firstInvalid) return;
    firstInvalid.focus();
    firstInvalid.scrollIntoView({ block: 'center' });
  }, [fieldErrors]);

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
      className="space-y-5"
      id={formId}
      method="post"
      onChange={onChange}
      onSubmit={onSubmit}
      ref={formRef}
    >
      {editing && originalSnapshot ? (
        <input name="original" type="hidden" value={originalSnapshot} />
      ) : null}
      <FieldGroup title={ptBR.contacts.fields.data}>
        <Field
          error={fieldErrors?.name?.[0]}
          label={ptBR.contacts.fields.name}
          nativeRequired={false}
          required
        >
          <Input
            defaultValue={initial?.name ?? ''}
            id="name"
            maxLength={160}
            name="name"
          />
        </Field>
        <Field
          error={fieldErrors?.phone?.[0]}
          helper={ptBR.contacts.fields.phoneHelper}
          label={ptBR.contacts.fields.phone}
          nativeRequired={false}
          required
        >
          <Input
            defaultValue={
              initial?.phone_e164 ? formatPhoneBR(initial.phone_e164) : ''
            }
            id="phone"
            inputMode="tel"
            name="phone"
            type="tel"
          />
        </Field>
        <Field error={fieldErrors?.city?.[0]} label={ptBR.contacts.fields.city}>
          <Input
            defaultValue={initial?.city ?? ''}
            id="city"
            maxLength={120}
            name="city"
          />
        </Field>
        <Select
          defaultValue={initial?.model_interest_id ?? 'none'}
          name="model_interest_id"
        >
          <Field
            error={fieldErrors?.model_interest_id?.[0]}
            label={ptBR.contacts.fields.model}
          >
            <SelectTrigger>
              <SelectValue placeholder={ptBR.contacts.fields.noModel} />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="none">{ptBR.contacts.fields.noModel}</SelectItem>
            {products.map((product) => (
              <SelectItem key={product.id} value={product.id}>
                {productLabel(product)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          name="source_type"
          onValueChange={(value) => {
            setSourceType(value as SourceType | 'none');
            setSourceDetailId('none');
          }}
          value={sourceType}
        >
          <Field
            error={fieldErrors?.source_type?.[0]}
            label={ptBR.contacts.fields.source}
          >
            <SelectTrigger>
              <SelectValue placeholder={ptBR.contacts.fields.noSource} />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.noSource}
            </SelectItem>
            {(['seeds', 'nets', 'spears'] as const).map((type) => (
              <SelectItem key={type} value={type}>
                {ptBR.settings.sources.groups[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          name="source_detail_id"
          onValueChange={setSourceDetailId}
          value={sourceDetailId}
        >
          <Field
            error={fieldErrors?.source_detail_id?.[0]}
            label={ptBR.contacts.fields.sourceDetail}
          >
            <SelectTrigger>
              <SelectValue placeholder={ptBR.contacts.fields.noSourceDetail} />
            </SelectTrigger>
          </Field>
          <SelectContent>
            <SelectItem value="none">
              {ptBR.contacts.fields.noSourceDetail}
            </SelectItem>
            {activeSourceDetails.map((detail) => (
              <SelectItem key={detail.id} value={detail.id}>
                {detail.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {showWorkflowFields ? (
          <>
            <Select
              defaultValue={initial?.stage_id ?? 'none'}
              name="stage_id"
              onValueChange={setSelectedStageId}
            >
              <Field
                error={fieldErrors?.stage_id?.[0]}
                label={ptBR.contacts.fields.stage}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={ptBR.contacts.fields.outsidePipeline}
                  >
                    {selectedStage &&
                    isTerminalPipelineStage(selectedStage.system_kind)
                      ? selectedStage.name
                      : undefined}
                  </SelectValue>
                </SelectTrigger>
              </Field>
              <SelectContent>
                <SelectItem value="none">
                  {ptBR.contacts.fields.outsidePipeline}
                </SelectItem>
                {selectableStages.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id}>
                    {stage.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canReassign ? (
              <Select
                defaultValue={initial?.assignee_user_id ?? 'none'}
                name="assignee_id"
              >
                <Field
                  error={fieldErrors?.assignee_id?.[0]}
                  label={ptBR.contacts.fields.assignee}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={ptBR.contacts.fields.noAssignee}
                    />
                  </SelectTrigger>
                </Field>
                <SelectContent>
                  <SelectItem value="none">
                    {ptBR.contacts.fields.noAssignee}
                  </SelectItem>
                  {profiles.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </>
        ) : null}
        <Field
          className="sm:col-span-2"
          error={fieldErrors?.notes?.[0]}
          label={ptBR.contacts.fields.notes}
        >
          <textarea
            className="min-h-24 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio"
            defaultValue={initial?.notes ?? ''}
            id="notes"
            maxLength={4000}
            name="notes"
          />
        </Field>
        <Field
          className="sm:col-span-2"
          helper={ptBR.contacts.fields.optOutHelper}
          label={ptBR.contacts.fields.optOut}
          layout="inline"
        >
          <Checkbox
            defaultChecked={initial?.opt_out ?? false}
            id="opt_out"
            name="opt_out"
            value="on"
          />
        </Field>
      </FieldGroup>

      {showTags ? (
        <FieldGroup title={ptBR.contacts.fields.tags}>
          {tags.length > 0 ? (
            tags.map((tag) => (
              <Field
                key={tag.id}
                label={<span style={{ color: tag.color }}>{tag.name}</span>}
                layout="inline"
              >
                <Checkbox name="tags" value={tag.id} />
              </Field>
            ))
          ) : (
            <p className="text-sm text-texto2">{ptBR.contacts.fields.noTags}</p>
          )}
        </FieldGroup>
      ) : null}

      <div className="space-y-2">
        {showActions ? (
          <Button disabled={pending} type="submit">
            {pending ? ptBR.contacts.fields.saving : submitLabel}
          </Button>
        ) : null}
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.saved}
        />
      </div>
    </form>
  );
}
