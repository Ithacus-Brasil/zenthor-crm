'use client';

import type { FormEvent } from 'react';
import type { Tables } from '@zenthor/db';
import { useFormAction } from '@/components/forms/use-form-action';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  addVariantAction,
  deleteVariantAction,
  updateVariantAction,
} from '@/app/(app)/estoque/actions';
import { ptBR } from '@/lib/i18n/pt-BR';

type Variant = Tables<'product_variants'>;

function VariantEditForm({
  productId,
  variant,
}: {
  productId: string;
  variant: Variant;
}) {
  const [state, onSubmit, pending] = useFormAction(
    updateVariantAction.bind(null, productId, variant.id),
  );
  const [deleteState, deleteOnSubmit, deletePending] = useFormAction(
    deleteVariantAction.bind(null, productId, variant.id),
  );

  function onDeleteSubmit(event: FormEvent<HTMLFormElement>) {
    const message = ptBR.inventory.colors.confirmDelete.replace(
      '{color}',
      () => variant.color,
    );

    if (!window.confirm(message)) {
      event.preventDefault();
      return;
    }

    deleteOnSubmit(event);
  }

  return (
    <div className="space-y-3 rounded-lg border border-neutral-200 p-4">
      <div className="flex items-start gap-4">
        <span
          aria-hidden="true"
          className="mt-8 size-8 shrink-0 rounded-full border border-neutral-200"
          style={{ backgroundColor: variant.color_hex ?? '#e5e5e5' }}
        />
        <form
          className="grid min-w-0 flex-1 gap-3 sm:grid-cols-3"
          method="post"
          onSubmit={onSubmit}
        >
          <input
            name="loaded_quantity"
            type="hidden"
            value={variant.quantity}
          />
          <div className="space-y-2">
            <Label htmlFor={`color-${variant.id}`}>
              {ptBR.inventory.colors.color}
            </Label>
            <Input
              defaultValue={variant.color}
              id={`color-${variant.id}`}
              name="color"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`color-hex-${variant.id}`}>
              {ptBR.inventory.colors.colorHex}
            </Label>
            <Input
              defaultValue={variant.color_hex ?? ''}
              id={`color-hex-${variant.id}`}
              maxLength={7}
              name="color_hex"
              placeholder={ptBR.inventory.colors.colorHexPlaceholder}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`quantity-${variant.id}`}>
              {ptBR.inventory.colors.quantity}
            </Label>
            <Input
              defaultValue={variant.quantity}
              id={`quantity-${variant.id}`}
              min={0}
              name="quantity"
              step={1}
              type="number"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-3">
            <Button disabled={pending} type="submit" variant="outline">
              {pending
                ? ptBR.inventory.colors.saving
                : ptBR.inventory.colors.save}
            </Button>
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.inventory.colors.saved}
            />
          </div>
        </form>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {variant.quantity === 0 ? (
          <form method="post" onSubmit={onDeleteSubmit}>
            <Button
              disabled={deletePending}
              type="submit"
              variant="destructive"
            >
              {ptBR.inventory.colors.delete}
            </Button>
          </form>
        ) : null}
        <SettingsActionMessage
          state={deleteState}
          successMessage={ptBR.inventory.colors.deleted}
        />
      </div>
    </div>
  );
}

function VariantReadOnly({ variant }: { variant: Variant }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-neutral-200 p-4">
      <span
        aria-hidden="true"
        className="size-8 shrink-0 rounded-full border border-neutral-200"
        style={{ backgroundColor: variant.color_hex ?? '#e5e5e5' }}
      />
      <span className="min-w-0 flex-1 font-medium">{variant.color}</span>
      <span className="text-sm text-neutral-600">
        {variant.quantity} {ptBR.inventory.colors.totalUnits}
      </span>
    </div>
  );
}

function AddVariantForm({ productId }: { productId: string }) {
  const [state, onSubmit, pending] = useFormAction(
    addVariantAction.bind(null, productId),
    { resetOnSuccess: true },
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.inventory.colors.add}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3 sm:grid-cols-3"
          method="post"
          onSubmit={onSubmit}
        >
          <div className="space-y-2">
            <Label htmlFor="new-color">{ptBR.inventory.colors.color}</Label>
            <Input id="new-color" name="color" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-color-hex">
              {ptBR.inventory.colors.colorHex}
            </Label>
            <Input
              id="new-color-hex"
              maxLength={7}
              name="color_hex"
              placeholder={ptBR.inventory.colors.colorHexPlaceholder}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-quantity">
              {ptBR.inventory.colors.quantity}
            </Label>
            <Input
              defaultValue={0}
              id="new-quantity"
              min={0}
              name="quantity"
              step={1}
              type="number"
            />
          </div>
          <div className="space-y-2 sm:col-span-3">
            <Button disabled={pending} type="submit">
              {pending
                ? ptBR.inventory.colors.saving
                : ptBR.inventory.colors.add}
            </Button>
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.inventory.colors.added}
            />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function VariantList({
  productId,
  variants,
  editable,
}: {
  productId: string;
  variants: Variant[];
  editable: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{ptBR.inventory.colors.title}</CardTitle>
        <p className="text-sm text-neutral-600">
          {ptBR.inventory.colors.description}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {variants.length ? (
          <div className="space-y-3">
            {variants.map((variant) =>
              editable ? (
                <VariantEditForm
                  key={JSON.stringify(variant)}
                  productId={productId}
                  variant={variant}
                />
              ) : (
                <VariantReadOnly key={variant.id} variant={variant} />
              ),
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-600">
            {ptBR.inventory.colors.noVariants}
          </p>
        )}
        {editable ? <AddVariantForm productId={productId} /> : null}
      </CardContent>
    </Card>
  );
}
