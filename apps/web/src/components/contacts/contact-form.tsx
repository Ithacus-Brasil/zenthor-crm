'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { formatPhoneBR } from '@zenthor/core';
import type { Database } from '@zenthor/db';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

type ContactFormAction = (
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
}) {
  const router = useRouter();
  const [selectedStageId, setSelectedStageId] = useState(
    initial?.stage_id ?? 'none',
  );
  const selectedStage = stages.find((stage) => stage.id === selectedStageId);
  const selectableStages = stages.filter(
    (stage) => !isTerminalPipelineStage(stage.system_kind),
  );
  const [state, onSubmit, pending] = useFormAction(action);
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
    if (state?.ok) {
      router.refresh();
    }
  }, [router, state]);

  return (
    <form className="space-y-5" method="post" onSubmit={onSubmit}>
      {editing && originalSnapshot ? (
        <input name="original" type="hidden" value={originalSnapshot} />
      ) : null}
      <FieldGroup title={ptBR.contacts.fields.data}>
        <div className="space-y-2">
          <Label htmlFor="name">{ptBR.contacts.fields.name}</Label>
          <Input
            defaultValue={initial?.name ?? ''}
            id="name"
            maxLength={160}
            name="name"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">{ptBR.contacts.fields.phone}</Label>
          <Input
            defaultValue={
              initial?.phone_e164 ? formatPhoneBR(initial.phone_e164) : ''
            }
            id="phone"
            inputMode="tel"
            name="phone"
            required
            type="tel"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="city">{ptBR.contacts.fields.city}</Label>
          <Input
            defaultValue={initial?.city ?? ''}
            id="city"
            maxLength={120}
            name="city"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="model_interest_id">
            {ptBR.contacts.fields.model}
          </Label>
          <Select
            defaultValue={initial?.model_interest_id ?? 'none'}
            name="model_interest_id"
          >
            <SelectTrigger id="model_interest_id">
              <SelectValue placeholder={ptBR.contacts.fields.noModel} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {ptBR.contacts.fields.noModel}
              </SelectItem>
              {products.map((product) => (
                <SelectItem key={product.id} value={product.id}>
                  {productLabel(product)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="source_type">{ptBR.contacts.fields.source}</Label>
          <Select
            name="source_type"
            onValueChange={(value) => {
              setSourceType(value as SourceType | 'none');
              setSourceDetailId('none');
            }}
            value={sourceType}
          >
            <SelectTrigger id="source_type">
              <SelectValue placeholder={ptBR.contacts.fields.noSource} />
            </SelectTrigger>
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
        </div>
        <div className="space-y-2">
          <Label htmlFor="source_detail_id">
            {ptBR.contacts.fields.sourceDetail}
          </Label>
          <Select
            name="source_detail_id"
            onValueChange={setSourceDetailId}
            value={sourceDetailId}
          >
            <SelectTrigger id="source_detail_id">
              <SelectValue placeholder={ptBR.contacts.fields.noSourceDetail} />
            </SelectTrigger>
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
        </div>
        {showWorkflowFields ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="stage_id">{ptBR.contacts.fields.stage}</Label>
              <Select
                defaultValue={initial?.stage_id ?? 'none'}
                name="stage_id"
                onValueChange={setSelectedStageId}
              >
                <SelectTrigger id="stage_id">
                  <SelectValue
                    placeholder={ptBR.contacts.fields.outsidePipeline}
                  >
                    {selectedStage &&
                    isTerminalPipelineStage(selectedStage.system_kind)
                      ? selectedStage.name
                      : undefined}
                  </SelectValue>
                </SelectTrigger>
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
            </div>
            {canReassign ? (
              <div className="space-y-2">
                <Label htmlFor="assignee_id">
                  {ptBR.contacts.fields.assignee}
                </Label>
                <Select
                  defaultValue={initial?.assignee_user_id ?? 'none'}
                  name="assignee_id"
                >
                  <SelectTrigger id="assignee_id">
                    <SelectValue
                      placeholder={ptBR.contacts.fields.noAssignee}
                    />
                  </SelectTrigger>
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
              </div>
            ) : null}
          </>
        ) : null}
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">{ptBR.contacts.fields.notes}</Label>
          <textarea
            className="min-h-24 w-full rounded-md border border-fio bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-fio"
            defaultValue={initial?.notes ?? ''}
            id="notes"
            maxLength={4000}
            name="notes"
          />
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
          <Checkbox
            defaultChecked={initial?.opt_out ?? false}
            id="opt_out"
            name="opt_out"
            value="on"
          />
          <Label htmlFor="opt_out">{ptBR.contacts.fields.optOut}</Label>
        </div>
      </FieldGroup>

      {showTags ? (
        <FieldGroup title={ptBR.contacts.fields.tags}>
          {tags.length > 0 ? (
            tags.map((tag) => (
              <div className="flex items-center gap-2" key={tag.id}>
                <Checkbox id={`tag-${tag.id}`} name="tags" value={tag.id} />
                <Label htmlFor={`tag-${tag.id}`} style={{ color: tag.color }}>
                  {tag.name}
                </Label>
              </div>
            ))
          ) : (
            <p className="text-sm text-texto2">{ptBR.contacts.fields.noTags}</p>
          )}
        </FieldGroup>
      ) : null}

      <div className="space-y-2">
        <Button disabled={pending} type="submit">
          {pending ? ptBR.contacts.fields.saving : submitLabel}
        </Button>
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.contacts.fields.saved}
        />
      </div>
    </form>
  );
}
