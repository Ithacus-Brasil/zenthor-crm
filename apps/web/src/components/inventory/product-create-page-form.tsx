'use client';

import { useCallback, useState } from 'react';
import { FormFooter } from '@/components/app/form-footer';
import { PageContainer } from '@/components/app/page-container';
import { PageHeader } from '@/components/app/page-header';
import { UnsavedChangesGuard } from '@/components/app/unsaved-changes-guard';
import { ProductForm } from '@/components/inventory/product-form';
import { ptBR } from '@/lib/i18n/pt-BR';

const formId = 'new-product-form';

export function ProductCreatePageForm({
  canEditPrice,
}: {
  canEditPrice: boolean;
}) {
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const markSaved = useCallback(() => setDirty(false), []);

  return (
    <>
      <UnsavedChangesGuard dirty={dirty} />
      <PageContainer className="space-y-6" width="form">
        <PageHeader
          breadcrumbs={[
            { href: '/estoque', label: ptBR.inventory.title },
            { label: 'Novo modelo' },
          ]}
          subtitle={ptBR.inventory.createDescription}
          title={ptBR.inventory.createTitle}
        />
        <ProductForm
          canEditPrice={canEditPrice}
          editable
          formId={formId}
          onDirtyChange={setDirty}
          onPendingChange={setPending}
          onSaved={markSaved}
          showActions={false}
        />
      </PageContainer>
      <FormFooter
        cancelHref="/estoque"
        form={formId}
        pending={pending}
        submitLabel={ptBR.inventory.save}
      />
    </>
  );
}
