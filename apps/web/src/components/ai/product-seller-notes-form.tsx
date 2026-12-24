'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveProductSellerNotesAction } from '@/app/(app)/ia/actions';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { AiSection } from '@/components/ai/ai-section';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

const copy = ptBR.aiSettings.pages.differentiators;

type ProductSellerNoteFormRow = {
  productId: string;
  label: string;
  notes: string;
};

export function ProductSellerNotesForm({
  products,
  enabled,
  updatedLabel,
}: {
  products: ProductSellerNoteFormRow[];
  enabled: boolean;
  updatedLabel: string;
}) {
  const router = useRouter();
  const initialRows = products.map((product) => ({ ...product }));
  const [savedRows, setSavedRows] =
    useState<ProductSellerNoteFormRow[]>(initialRows);
  const [rows, setRows] = useState<ProductSellerNoteFormRow[]>(initialRows);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(savedRows) !== JSON.stringify(rows);

  function save() {
    const savedNotesByProductId = new Map(
      savedRows.map(({ productId, notes }) => [productId, notes]),
    );
    const payload = rows
      .filter(
        ({ productId, notes }) =>
          savedNotesByProductId.get(productId) !== notes,
      )
      .map(({ productId, notes }) => ({
        product_id: productId,
        notes,
      }));

    startTransition(() => {
      void saveProductSellerNotesAction(payload)
        .then((result) => {
          if ('error' in result) {
            notify.error(result.error);
            return;
          }
          setSavedRows(rows);
          notify.success(ptBR.aiSettings.common.saveSuccess);
          router.refresh();
        })
        .catch(() => notify.error(ptBR.aiSettings.common.saveError));
    });
  }

  return (
    <div className="w-full max-w-form-ai space-y-4">
      <AiPageHeader
        description={copy.description}
        dirty={dirty}
        enabled={enabled}
        onSave={save}
        saving={pending}
        title={copy.title}
      />
      {rows.length === 0 ? (
        <AiSection>
          <p className="text-size-label text-texto2">{copy.empty}</p>
        </AiSection>
      ) : (
        rows.map((product, index) => (
          <AiSection className="space-y-3" key={product.productId}>
            <div className="space-y-1.5">
              <Label htmlFor={`product-seller-notes-${index}`}>
                {copy.notesLabel}: {product.label}
              </Label>
              <Textarea
                id={`product-seller-notes-${index}`}
                maxLength={1500}
                onChange={(event) =>
                  setRows((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index
                        ? { ...row, notes: event.target.value }
                        : row,
                    ),
                  )
                }
                value={product.notes}
              />
            </div>
          </AiSection>
        ))
      )}
      <AiPageFooter
        dirty={dirty}
        onSave={save}
        saving={pending}
        text={updatedLabel}
      />
    </div>
  );
}
