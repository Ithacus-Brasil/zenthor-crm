'use client';

import { formatCurrencyBRL } from '@zenthor/core';
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { markWonAction } from '@/app/(app)/pipeline/actions';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioCard } from '@/components/ui/radio-card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { saoPauloToday, wonCardDateLabel } from '@/lib/pipeline/board';
import { wonSaleSchema } from '@/lib/pipeline/schemas';
import type {
  PipelineCardData,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';

type WonDialogProps = {
  contact: PipelineCardData;
  onOpenChange: (open: boolean) => void;
  onSuccess: (dateLabel: string, soldThisMonth: boolean) => void;
  open: boolean;
  products: PipelineProductOption[];
};

function contactSubtitle(contact: PipelineCardData) {
  const responsible =
    contact.assigneeKind === 'ai'
      ? 'IA Z-Thor'
      : contact.assigneeKind === 'none'
        ? 'sem responsável'
        : (contact.assigneeName ?? 'sem responsável');
  return `${contact.name} · negócio de ${responsible}`;
}

export function WonDialog({
  contact,
  onOpenChange,
  onSuccess,
  open,
  products,
}: WonDialogProps) {
  const initialProduct =
    products.find(({ id }) => id === contact.modelId) ?? null;
  const [productId, setProductId] = useState(initialProduct?.id ?? '');
  const initialVariant =
    initialProduct?.variants.find(({ quantity }) => quantity > 0) ?? null;
  const [variantId, setVariantId] = useState(initialVariant?.id ?? '');
  const [saleValue, setSaleValue] = useState(
    initialProduct?.price === null || initialProduct?.price === undefined
      ? ''
      : formatCurrencyBRL(initialProduct.price),
  );
  const [downPayment, setDownPayment] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [installments, setInstallments] = useState('1');
  const [saleDate, setSaleDate] = useState(saoPauloToday());
  const [deliveryType, setDeliveryType] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [note, setNote] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const handledSuccess = useRef<object | null>(null);
  const [state, formAction, pending] = useActionState(
    markWonAction.bind(null, contact.id),
    null,
  );
  const selectedProduct = products.find(({ id }) => id === productId) ?? null;
  const selectedVariant =
    selectedProduct?.variants.find(({ id }) => id === variantId) ?? null;
  const isCardPayment =
    paymentMethod === 'credit_card' || paymentMethod === 'down_payment_card';
  const values = {
    product_id: productId,
    variant_id: variantId,
    value: saleValue,
    down_payment: downPayment,
    payment_method: paymentMethod,
    installments: isCardPayment ? installments : '',
    sale_date: saleDate,
    delivery_type: deliveryType,
    delivery_date: deliveryDate,
    note,
  };
  const validation = wonSaleSchema.safeParse(values);
  const canSubmit =
    validation.success &&
    Boolean(selectedVariant && selectedVariant.quantity > 0);

  useEffect(() => {
    if (!state?.ok || handledSuccess.current === state) return;
    handledSuccess.current = state;

    const soldAt = new Date(`${saleDate}T12:00:00-03:00`).toISOString();
    const today = saoPauloToday();
    onSuccess(
      wonCardDateLabel(
        {
          delivery_date: deliveryDate || null,
          sold_at: soldAt,
        },
        today,
      ),
      saleDate.slice(0, 7) === today.slice(0, 7),
    );
  }, [deliveryDate, onSuccess, saleDate, state]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const result = wonSaleSchema.safeParse(values);
    if (!result.success || !selectedVariant || selectedVariant.quantity < 1) {
      event.preventDefault();
      setClientError(
        !result.success
          ? (result.error.issues[0]?.message ?? 'Confira os dados da venda.')
          : 'Selecione uma cor com estoque disponível.',
      );
      return;
    }
    setClientError(null);
  }

  function selectProduct(nextProductId: string) {
    const nextProduct = products.find(({ id }) => id === nextProductId) ?? null;
    const nextVariant =
      nextProduct?.variants.find(({ quantity }) => quantity > 0) ?? null;
    setProductId(nextProduct?.id ?? '');
    setVariantId(nextVariant?.id ?? '');
    setSaleValue(
      nextProduct?.price === null || nextProduct?.price === undefined
        ? ''
        : formatCurrencyBRL(nextProduct.price),
    );
    setClientError(null);
  }

  const variants = selectedProduct?.variants ?? [];
  const error = clientError ?? state?.error;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-[760px]">
        <DialogHeader>
          <DialogTitle>Marcar como ganho</DialogTitle>
          <DialogDescription>{contactSubtitle(contact)}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4" onSubmit={handleSubmit}>
          <input name="product_id" type="hidden" value={productId} />
          <input name="variant_id" type="hidden" value={variantId} />
          <input name="value" type="hidden" value={saleValue} />
          <input name="down_payment" type="hidden" value={downPayment} />
          <input name="payment_method" type="hidden" value={paymentMethod} />
          <input
            name="installments"
            type="hidden"
            value={isCardPayment ? installments : ''}
          />
          <input name="delivery_type" type="hidden" value={deliveryType} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="won-product">Modelo vendido *</Label>
              <Select onValueChange={selectProduct} value={productId || 'none'}>
                <SelectTrigger aria-label="Modelo vendido" id="won-product">
                  <SelectValue placeholder="Selecione o modelo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Selecione o modelo</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.brand} {product.model}
                      {product.version ? ` ${product.version}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-variant">Cor *</Label>
              <Select
                onValueChange={(value) =>
                  setVariantId(value === 'none' ? '' : value)
                }
                value={variantId || 'none'}
              >
                <SelectTrigger
                  aria-label="Cor"
                  disabled={!selectedProduct}
                  id="won-variant"
                >
                  <SelectValue placeholder="Selecione a cor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Selecione a cor</SelectItem>
                  {variants.map((variant) => (
                    <SelectItem
                      disabled={variant.quantity < 1}
                      key={variant.id}
                      value={variant.id}
                    >
                      {variant.quantity > 0
                        ? `${variant.color} · ${variant.quantity} no estoque`
                        : `${variant.color} · sem estoque`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-value">Valor total da venda *</Label>
              <Input
                autoComplete="off"
                id="won-value"
                inputMode="decimal"
                onChange={(event) => setSaleValue(event.target.value)}
                placeholder="R$ 0,00"
                value={saleValue}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-down-payment">Entrada</Label>
              <Input
                autoComplete="off"
                id="won-down-payment"
                inputMode="decimal"
                onChange={(event) => setDownPayment(event.target.value)}
                placeholder="R$ 0,00"
                value={downPayment}
              />
              <p className="text-meta text-texto2">
                Deixe em branco se não houve entrada
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Forma de pagamento *</Label>
            <RadioCard
              ariaLabel="Forma de pagamento"
              name="payment-method-choice"
              onValueChange={(value) => {
                setPaymentMethod(value);
                setClientError(null);
              }}
              options={[
                { value: 'credit_card', label: 'Cartão de crédito' },
                { value: 'pix', label: 'Pix' },
                { value: 'cash', label: 'Dinheiro' },
                { value: 'down_payment_card', label: 'Entrada + cartão' },
              ]}
              required
              value={paymentMethod}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="won-installments">Parcelas no cartão</Label>
              <Select
                disabled={!isCardPayment}
                onValueChange={setInstallments}
                value={installments}
              >
                <SelectTrigger
                  aria-label="Parcelas no cartão"
                  disabled={!isCardPayment}
                  id="won-installments"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 24 }, (_, index) => {
                    const value = String(index + 1);
                    return (
                      <SelectItem key={value} value={value}>
                        {value}x
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-sale-date">Data da venda *</Label>
              <Input
                id="won-sale-date"
                max={saoPauloToday()}
                name="sale_date"
                onChange={(event) => setSaleDate(event.target.value)}
                required
                type="date"
                value={saleDate}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-delivery-type">Entrega</Label>
              <Select
                onValueChange={(value) =>
                  setDeliveryType(value === 'none' ? '' : value)
                }
                value={deliveryType || 'none'}
              >
                <SelectTrigger aria-label="Entrega" id="won-delivery-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não informado</SelectItem>
                  <SelectItem value="store_pickup">Retirada na loja</SelectItem>
                  <SelectItem value="home_delivery">Entrega em casa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="won-delivery-date">Data da entrega</Label>
              <Input
                id="won-delivery-date"
                min={saleDate}
                onChange={(event) => setDeliveryDate(event.target.value)}
                type="date"
                value={deliveryDate}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="won-note">Observação</Label>
            <textarea
              className="min-h-20 w-full resize-y rounded-control border border-fio bg-fundo px-3 py-2 text-body text-marinho outline-none focus-visible:ring-2 focus-visible:ring-marinho"
              id="won-note"
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ex.: cliente leva o capacete de brinde"
              value={note}
            />
          </div>

          <div
            className="rounded-control bg-faixa px-3 py-2.5 text-[13px] text-marinho"
            role="status"
          >
            Ao confirmar, o estoque da {selectedProduct?.model ?? 'modelo'}{' '}
            {selectedVariant?.color ?? 'cor'} passa de{' '}
            {selectedVariant?.quantity ?? 0} para{' '}
            {Math.max(0, (selectedVariant?.quantity ?? 0) - 1)} e o negócio vai
            para Ganho.
          </div>

          {error ? (
            <p className="text-sm text-alerta" role="alert">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancelar
            </Button>
            <Button disabled={pending || !canSubmit} type="submit">
              {pending ? 'Salvando…' : 'Confirmar venda'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
