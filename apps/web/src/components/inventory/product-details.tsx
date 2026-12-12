'use client';

import type { Tables } from '@zenthor/db';
import { ArrowRight, MoreHorizontal, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import {
  adjustVariantQuantityAction,
  addVariantAction,
  deleteVariantAction,
  updateVariantAction,
  updateProductPriceAction,
} from '@/app/(app)/estoque/actions';
import { InventoryGallery } from '@/components/inventory/media-gallery';
import { ProductForm } from '@/components/inventory/product-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Tag } from '@/components/ui/tag';
import { useFormAction } from '@/components/forms/use-form-action';
import { SettingsActionMessage } from '@/components/settings/settings-action-message';
import {
  formatInventoryPhotoCount,
  formatInventoryPrice,
  movementReasonLabel,
  parseInventoryPrice,
  type StockMovementReason,
} from '@/lib/inventory/helpers';
import type { MediaGroup } from '@/lib/inventory/media';
import { ptBR } from '@/lib/i18n/pt-BR';

type Product = Tables<'products'>;
type Variant = Tables<'product_variants'>;

export type InventoryMovementSummary = {
  actorName: string | null;
  after: number;
  before: number;
  color: string;
  createdAt: string;
  id: number;
  note: string | null;
  reason: StockMovementReason;
  variantId: string;
};

type ProductDetailsProps = {
  canEditPrice: boolean;
  editable: boolean;
  historyError: boolean;
  mediaError: boolean;
  mediaGroups: MediaGroup[];
  movements: InventoryMovementSummary[];
  product: Product;
  variantsError: boolean;
  variants: Variant[];
};

function shortDate(value: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(value));
}

function formatPriceEntry(value: string) {
  const parsed = parseInventoryPrice(value);

  return parsed === null ? value : formatInventoryPrice(parsed);
}

function isLightColor(colorHex: string | null) {
  if (!colorHex) return true;
  const values = colorHex
    .slice(1)
    .match(/.{2}/g)
    ?.map((value) => Number.parseInt(value, 16));

  if (!values || values.length !== 3) return true;

  const [red, green, blue] = values;

  return red !== undefined && green !== undefined && blue !== undefined
    ? (red * 299 + green * 587 + blue * 114) / 1000 >= 220
    : true;
}

function ProductFichaDialog({
  canEditPrice,
  product,
}: {
  canEditPrice: boolean;
  product: Product;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const onSaved = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);

  return (
    <>
      <Button onClick={() => setOpen(true)} type="button" variant="secondary">
        {ptBR.inventory.productEdit.button}
      </Button>
      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.inventory.productEdit.save}
        onConfirm={() => formRef.current?.requestSubmit()}
        onOpenChange={setOpen}
        open={open}
        scrollableBody
        subtitle={ptBR.inventory.productEdit.subtitle}
        title={ptBR.inventory.productEdit.title}
      >
        <ProductForm
          canEditPrice={canEditPrice}
          compactSections
          editable
          formRef={formRef}
          hidePrice
          onPendingChange={setPending}
          onSaved={onSaved}
          product={product}
          showActions={false}
        />
      </Modal>
    </>
  );
}

function AddVariantDialog({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(
    addVariantAction.bind(null, productId),
    { resetOnSuccess: true },
  );

  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      router.refresh();
    }
  }, [router, state]);

  return (
    <>
      <Button
        className="px-0 py-0 text-[13px]"
        onClick={() => setOpen(true)}
        type="button"
        variant="ghost"
      >
        <Plus aria-hidden="true" size={14} strokeWidth={2} />
        {ptBR.inventory.colors.newColor}
      </Button>
      <Modal
        confirmDisabled={pending}
        confirmLabel={ptBR.inventory.colors.addTitle}
        onConfirm={() => formRef.current?.requestSubmit()}
        onOpenChange={setOpen}
        open={open}
        title={ptBR.inventory.colors.addTitle}
      >
        <form
          ref={formRef}
          className="grid gap-4 sm:grid-cols-2"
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
          <div className="space-y-2 sm:col-span-2">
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
          <div className="sm:col-span-2">
            <SettingsActionMessage
              state={state}
              successMessage={ptBR.inventory.colors.added}
            />
          </div>
        </form>
      </Modal>
    </>
  );
}

function VariantOverflowMenu({
  productId,
  variant,
}: {
  productId: string;
  variant: Variant;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(
    deleteVariantAction.bind(null, productId, variant.id),
  );
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      router.refresh();
    }
  }, [router, state]);

  function onDeleteSubmit(event: FormEvent<HTMLFormElement>) {
    if (
      !window.confirm(
        ptBR.inventory.colors.confirmDelete.replace(
          '{color}',
          () => variant.color,
        ),
      )
    ) {
      event.preventDefault();
      return;
    }

    onSubmit(event);
  }

  return (
    <div className="relative">
      <Button
        aria-expanded={open}
        aria-label={ptBR.inventory.colors.moreActions.replace(
          '{color}',
          variant.color,
        )}
        className="size-8 p-0"
        onClick={() => setOpen((value) => !value)}
        size="icon"
        type="button"
        variant="ghost"
      >
        <MoreHorizontal aria-hidden="true" size={18} strokeWidth={2} />
      </Button>
      {open ? (
        <div className="absolute right-0 top-full z-10 mt-1 min-w-40 rounded-card border border-fio bg-branco p-2 shadow-floating">
          <Button
            className="w-full justify-start"
            onClick={() => {
              setOpen(false);
              setEditOpen(true);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            {ptBR.inventory.colors.edit}
          </Button>
          <form method="post" onSubmit={onDeleteSubmit}>
            <Button
              className="w-full justify-start"
              disabled={pending || variant.quantity !== 0}
              size="sm"
              title={
                variant.quantity !== 0
                  ? ptBR.inventory.colors.deleteRequiresZero
                  : undefined
              }
              type="submit"
              variant="destructive"
            >
              {ptBR.inventory.colors.delete}
            </Button>
          </form>
          <SettingsActionMessage
            state={state}
            successMessage={ptBR.inventory.colors.deleted}
          />
        </div>
      ) : null}
      <EditVariantDialog
        onOpenChange={setEditOpen}
        open={editOpen}
        productId={productId}
        variant={variant}
      />
    </div>
  );
}

function EditVariantDialog({
  onOpenChange,
  open,
  productId,
  variant,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  productId: string;
  variant: Variant;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction(
    updateVariantAction.bind(null, productId, variant.id),
  );

  useEffect(() => {
    if (state?.ok) {
      onOpenChange(false);
      router.refresh();
    }
  }, [onOpenChange, router, state]);

  return (
    <Modal
      confirmDisabled={pending}
      confirmLabel={ptBR.inventory.colors.save}
      onConfirm={() => formRef.current?.requestSubmit()}
      onOpenChange={onOpenChange}
      open={open}
      title={ptBR.inventory.colors.edit}
    >
      <form ref={formRef} className="grid gap-4" onSubmit={onSubmit}>
        <input name="loaded_quantity" type="hidden" value={variant.quantity} />
        <div className="space-y-2">
          <Label htmlFor={`edit-color-${variant.id}`}>
            {ptBR.inventory.colors.color}
          </Label>
          <Input
            defaultValue={variant.color}
            id={`edit-color-${variant.id}`}
            name="color"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`edit-color-hex-${variant.id}`}>
            {ptBR.inventory.colors.colorHex}
          </Label>
          <Input
            defaultValue={variant.color_hex ?? ''}
            id={`edit-color-hex-${variant.id}`}
            maxLength={7}
            name="color_hex"
            placeholder={ptBR.inventory.colors.colorHexPlaceholder}
          />
        </div>
        <input name="quantity" type="hidden" value={variant.quantity} />
        <SettingsActionMessage
          state={state}
          successMessage={ptBR.inventory.colors.saved}
        />
      </form>
    </Modal>
  );
}

function VariantStockRow({
  editable,
  movement,
  photoCount,
  productId,
  variant,
}: {
  editable: boolean;
  movement?: InventoryMovementSummary;
  photoCount: number;
  productId: string;
  variant: Variant;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function changeQuantity(delta: -1 | 1) {
    setError(null);
    startTransition(async () => {
      const result = await adjustVariantQuantityAction(
        productId,
        variant.id,
        variant.quantity,
        delta,
      );

      if (!result?.ok) {
        setError(result?.error ?? ptBR.inventory.colors.error);
      }

      router.refresh();
    });
  }

  const lastChange = movement
    ? [
        movement.note?.trim() || movementReasonLabel(movement.reason),
        movement.actorName || ptBR.inventory.history.system,
        shortDate(movement.createdAt),
      ].join(' · ')
    : null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-fio py-2 last:border-b-0 xl:grid xl:grid-cols-[110px_96px_56px_minmax(0,1fr)_32px]">
      <div className="flex min-w-0 items-center gap-2 xl:w-[110px]">
        <span
          aria-hidden="true"
          className={`size-3.5 shrink-0 rounded-full ${
            isLightColor(variant.color_hex) ? 'ring-1 ring-fio' : ''
          }`}
          style={{
            backgroundColor: variant.color_hex ?? 'var(--color-faixa)',
          }}
        />
        <span className="min-w-0 truncate text-[14px] font-medium text-marinho">
          {variant.color}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {editable ? (
          <Button
            aria-label={`${ptBR.inventory.colors.decrease} ${variant.color}`}
            className="size-8 px-0 py-0"
            disabled={pending || variant.quantity === 0}
            onClick={() => changeQuantity(-1)}
            size="sm"
            type="button"
            variant="secondary"
          >
            −
          </Button>
        ) : null}
        <span
          className={`min-w-6 text-center text-[15px] font-semibold ${
            variant.quantity === 0 ? 'text-alerta' : 'text-marinho'
          }`}
        >
          {variant.quantity}
        </span>
        {editable ? (
          <Button
            aria-label={`${ptBR.inventory.colors.increase} ${variant.color}`}
            className="size-8 px-0 py-0"
            disabled={pending}
            onClick={() => changeQuantity(1)}
            size="sm"
            type="button"
            variant="secondary"
          >
            +
          </Button>
        ) : null}
      </div>
      <span className="shrink-0 whitespace-nowrap text-meta xl:w-[56px]">
        {formatInventoryPhotoCount(photoCount)}
      </span>
      {lastChange ? (
        <span className="ml-auto min-w-0 truncate text-right text-meta xl:ml-0">
          {ptBR.inventory.colors.lastChange}: {lastChange}
        </span>
      ) : (
        <span aria-hidden="true" className="hidden xl:block" />
      )}
      {editable ? (
        <VariantOverflowMenu productId={productId} variant={variant} />
      ) : null}
      {error ? (
        <p
          aria-live="polite"
          className="basis-full rounded-control bg-alerta/8 px-3 py-2 text-[12px] text-alerta"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

function specificationRows(product: Product) {
  const number = (value: number) =>
    new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value);
  const battery = [
    product.battery_type,
    product.battery_removable === true
      ? ptBR.inventory.specifications.removable
      : null,
    product.battery_voltage_v === null
      ? null
      : `${number(product.battery_voltage_v)} V`,
    product.battery_capacity_ah === null
      ? null
      : `${number(product.battery_capacity_ah)} Ah`,
  ].filter((value): value is string => Boolean(value));

  const rows: { label: string; value: string | null }[] = [
    {
      label: ptBR.inventory.specifications.range,
      value: product.range_km === null ? null : `${product.range_km} km`,
    },
    {
      label: ptBR.inventory.specifications.speed,
      value:
        product.top_speed_kmh === null ? null : `${product.top_speed_kmh} km/h`,
    },
    {
      label: ptBR.inventory.specifications.battery,
      value: battery.length > 0 ? battery.join(' · ') : null,
    },
    {
      label: ptBR.inventory.specifications.chargeTime,
      value: product.charge_time,
    },
    {
      label: ptBR.inventory.specifications.brakes,
      value: product.brakes,
    },
    {
      label: ptBR.inventory.specifications.suspension,
      value: product.suspension,
    },
    {
      label: ptBR.inventory.specifications.power,
      value: product.power_w === null ? null : `${product.power_w} W`,
    },
    {
      label: ptBR.inventory.specifications.wheel,
      value: product.wheel_size,
    },
  ];

  return rows.filter((row): row is { label: string; value: string } =>
    Boolean(row.value),
  );
}

export function ProductDetails({
  canEditPrice,
  editable,
  historyError,
  mediaError,
  mediaGroups,
  movements,
  product,
  variantsError,
  variants,
}: ProductDetailsProps) {
  const router = useRouter();
  const modelName = [product.model, product.version].filter(Boolean).join(' ');
  const initialPrice = formatInventoryPrice(product.price);
  const [price, setPrice] = useState(initialPrice);
  const savedPrice = product.price;
  const [priceState, setPriceState] = useState<{
    ok?: boolean;
    error?: string;
  } | null>(null);
  const [pricePending, setPricePending] = useState(false);
  const latestMovementByVariant = new Map<string, InventoryMovementSummary>();

  for (const movement of movements) {
    if (!latestMovementByVariant.has(movement.variantId)) {
      latestMovementByVariant.set(movement.variantId, movement);
    }
  }

  const photoCountByVariant = new Map(
    mediaGroups.map((group) => [group.key, group.items.length] as const),
  );

  async function onPriceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPriceState(null);
    setPricePending(true);

    try {
      const result = await updateProductPriceAction(
        product.id,
        new FormData(event.currentTarget),
      );

      setPriceState(result);

      if (result?.ok) {
        router.refresh();
      }
    } catch {
      setPriceState({ error: ptBR.inventory.productSaveError });
    } finally {
      setPricePending(false);
    }
  }

  const specificationItems = specificationRows(product);

  return (
    <div className="w-full space-y-6">
      <nav
        aria-label={ptBR.inventory.breadcrumb}
        className="flex items-center gap-2 text-[13px] text-texto2"
      >
        <Link className="hover:text-marinho hover:underline" href="/estoque">
          {ptBR.inventory.title}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{modelName}</span>
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-page-title text-marinho">{modelName}</h1>
          <Tag>
            {productVariantsTotal(variants)} {ptBR.inventory.summary.units}
          </Tag>
          {!product.active ? <Tag>{ptBR.inventory.inactive}</Tag> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <ProductFichaDialog canEditPrice={canEditPrice} product={product} />
          ) : null}
          <Button
            disabled={
              !canEditPrice ||
              parseInventoryPrice(price) === savedPrice ||
              pricePending
            }
            form="product-price-form"
            type="submit"
            variant="primary"
          >
            {pricePending
              ? ptBR.inventory.price.saving
              : ptBR.inventory.price.save}
          </Button>
        </div>
      </header>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card className="rounded-card border-fio bg-branco p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-section-title text-marinho">
                {ptBR.inventory.colors.detailTitle}
              </h2>
              {editable ? <AddVariantDialog productId={product.id} /> : null}
            </div>
            {variantsError ? (
              <p
                aria-live="polite"
                className="rounded-control bg-alerta/8 px-3 py-2 text-sm text-alerta"
              >
                {ptBR.inventory.colors.error}
              </p>
            ) : variants.length === 0 ? (
              <p className="py-4 text-sm text-texto2">
                {ptBR.inventory.colors.noVariants}
              </p>
            ) : (
              variants.map((variant) => (
                <VariantStockRow
                  key={variant.id}
                  editable={editable}
                  movement={latestMovementByVariant.get(variant.id)}
                  photoCount={photoCountByVariant.get(variant.id) ?? 0}
                  productId={product.id}
                  variant={variant}
                />
              ))
            )}
          </Card>

          <InventoryGallery
            editable={editable}
            groups={mediaGroups}
            loadError={mediaError}
            productId={product.id}
            productModel={modelName}
          />
        </div>

        <aside className="min-w-0 space-y-4">
          <Card className="rounded-card border-fio bg-branco p-4">
            <h2 className="mb-4 text-section-title text-marinho">
              {ptBR.inventory.specificationSheet}
            </h2>
            {specificationItems.length > 0 ? (
              <dl className="space-y-3">
                {specificationItems.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-3 text-[13px]"
                  >
                    <dt className="text-texto2">{item.label}</dt>
                    <dd className="text-right font-semibold text-marinho">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-meta">{ptBR.inventory.noSpecifications}</p>
            )}
          </Card>

          <Card className="rounded-card border-fio bg-branco p-4">
            <h2 className="mb-4 text-section-title text-marinho">
              {ptBR.inventory.price.title}
            </h2>
            <form
              id="product-price-form"
              className="space-y-3"
              method="post"
              onSubmit={onPriceSubmit}
            >
              <div className="space-y-2">
                <Label htmlFor="price">{ptBR.inventory.fields.price}</Label>
                <Input
                  autoComplete="off"
                  disabled={!canEditPrice || pricePending}
                  id="price"
                  inputMode="decimal"
                  name="price"
                  onChange={(event) => setPrice(event.currentTarget.value)}
                  onBlur={(event) => {
                    const value = event.currentTarget.value;
                    const parsed = parseInventoryPrice(value);
                    if (value.trim() && parsed === null) {
                      setPriceState({
                        error: ptBR.inventory.validation.invalidPrice,
                      });
                      return;
                    }
                    setPriceState(null);
                    setPrice(formatPriceEntry(value));
                  }}
                  placeholder="R$ 0,00"
                  value={price}
                />
              </div>
              <SettingsActionMessage
                state={priceState}
                successMessage={ptBR.inventory.price.saved}
              />
            </form>
            <div className="mt-3 flex items-start justify-between gap-3 text-[13px]">
              <span className="text-texto2">
                {ptBR.inventory.price.condition}
              </span>
              <span className="text-right font-semibold text-marinho">
                {product.default_payment_condition ||
                  ptBR.inventory.history.unknownColor}
              </span>
            </div>
            <p className="mt-3 text-meta">{ptBR.inventory.price.info}</p>
          </Card>

          {editable ? (
            <Card className="rounded-card border-fio bg-branco p-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-section-title text-marinho">
                  {ptBR.inventory.history.detailTitle}
                </h2>
                <Link
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-marinho hover:underline"
                  href={`/estoque/${product.id}?tab=historico`}
                >
                  {ptBR.inventory.history.viewAll}
                  <ArrowRight aria-hidden="true" size={14} strokeWidth={2} />
                </Link>
              </div>
              {historyError ? (
                <p className="rounded-control bg-alerta/8 px-3 py-2 text-sm text-alerta">
                  {ptBR.inventory.history.loadError}
                </p>
              ) : movements.length > 0 ? (
                <div className="space-y-3">
                  {movements.slice(0, 5).map((movement) => (
                    <div key={movement.id} className="space-y-1">
                      <p className="text-[13px] font-semibold text-marinho">
                        {movement.color}: {movement.before} → {movement.after}
                      </p>
                      <p className="text-meta">
                        {movement.note?.trim() ||
                          movementReasonLabel(movement.reason)}{' '}
                        · {movement.actorName || ptBR.inventory.history.system}{' '}
                        · {shortDate(movement.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-meta">
                  {ptBR.inventory.history.noMovements}
                </p>
              )}
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function productVariantsTotal(variants: readonly Variant[]) {
  return variants.reduce((total, variant) => total + variant.quantity, 0);
}
