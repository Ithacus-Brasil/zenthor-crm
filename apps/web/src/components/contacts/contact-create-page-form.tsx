'use client';

import { useCallback, useState } from 'react';
import { FormFooter } from '@/components/app/form-footer';
import { PageContainer } from '@/components/app/page-container';
import { PageHeader } from '@/components/app/page-header';
import { UnsavedChangesGuard } from '@/components/app/unsaved-changes-guard';
import { Card } from '@/components/ui/card';
import {
  ContactForm,
  type ContactFormAction,
  type ContactFormInitialValues,
  type ContactFormProduct,
  type ContactFormProfile,
  type ContactFormSourceDetail,
  type ContactFormStage,
  type ContactFormTag,
} from '@/components/contacts/contact-form';
import { ptBR } from '@/lib/i18n/pt-BR';

const formId = 'new-contact-form';

type ContactCreatePageFormProps = {
  action: ContactFormAction;
  canReassign: boolean;
  initial: ContactFormInitialValues;
  loadError: boolean;
  products: ContactFormProduct[];
  profiles: ContactFormProfile[];
  sourceDetails: ContactFormSourceDetail[];
  stages: ContactFormStage[];
  tags: ContactFormTag[];
};

export function ContactCreatePageForm({
  action,
  canReassign,
  initial,
  loadError,
  products,
  profiles,
  sourceDetails,
  stages,
  tags,
}: ContactCreatePageFormProps) {
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const markSaved = useCallback(() => setDirty(false), []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <UnsavedChangesGuard dirty={dirty} />
      <div className="min-h-0 flex-1 overflow-y-auto" data-layout-scroll>
        <PageContainer className="space-y-6" width="form">
          <PageHeader
            breadcrumbs={[
              { href: '/contatos', label: ptBR.contacts.title },
              { label: 'Novo contato' },
            ]}
            subtitle={ptBR.contacts.createDescription}
            title={ptBR.contacts.newContact}
          />
          {loadError ? (
            <Card className="border-alerta/20 bg-alerta/8 p-4 text-sm text-alerta">
              {ptBR.contacts.errors.loadOptions}
            </Card>
          ) : null}
          <ContactForm
            action={action}
            canReassign={canReassign}
            formId={formId}
            initial={initial}
            onDirtyChange={setDirty}
            onPendingChange={setPending}
            onSaved={markSaved}
            products={products}
            profiles={profiles}
            showActions={false}
            showTags
            showWorkflowFields
            sourceDetails={sourceDetails}
            stages={stages}
            tags={tags}
          />
        </PageContainer>
      </div>
      <FormFooter
        cancelHref="/contatos"
        form={formId}
        pending={pending}
        pinned
        submitLabel={ptBR.contacts.createSubmit}
      />
    </div>
  );
}
