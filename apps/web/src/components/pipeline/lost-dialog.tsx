'use client';

import { formatDateBR } from '@zenthor/core';
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { markLostAction } from '@/app/(app)/pipeline/actions';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InfoStrip, Modal } from '@/components/ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { productLabel } from '@/lib/inventory/product-label';
import { lostContactSchema } from '@/lib/pipeline/schemas';
import { saoPauloToday } from '@/lib/pipeline/board';
import { cn } from '@/lib/utils';
import { useActionToast } from '@/lib/hooks/use-action-toast';
import { ptBR } from '@/lib/i18n/pt-BR';
import type {
  PipelineCardData,
  PipelineLostReasonOption,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';

type LostDialogProps = {
  contact: PipelineCardData;
  initialReasonId?: string;
  onOpenChange: (open: boolean) => void;
  onSuccess: (reasonId: string) => void;
  open: boolean;
  products: PipelineProductOption[];
  reasons: PipelineLostReasonOption[];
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

function addSaoPauloDays(days: number) {
  const today = saoPauloToday();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const day = Number(today.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function dateOptionLabel(days: number) {
  return `${days} dias · ${formatDateBR(`${addSaoPauloDays(days)}T12:00:00.000Z`)}`;
}

export function LostDialog({
  contact,
  initialReasonId,
  onOpenChange,
  onSuccess,
  open,
  products,
  reasons,
}: LostDialogProps) {
  const initialReason = reasons.find(({ id }) => id === initialReasonId);
  const [reasonId, setReasonId] = useState(initialReason?.id ?? '');
  const [comment, setComment] = useState('');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [where, setWhere] = useState('');
  const [variantId, setVariantId] = useState('');
  const [backInStockAlert, setBackInStockAlert] = useState(true);
  const [recoveryPreset, setRecoveryPreset] = useState(
    initialReason?.recovery_delay_days != null ? 'default' : '',
  );
  const [customRecoveryDate, setCustomRecoveryDate] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const handledSuccess = useRef<object | null>(null);
  const [state, formAction, pending] = useActionState(
    markLostAction.bind(null, contact.id),
    null,
  );
  useActionToast(state, ptBR.contacts.activity.lost);
  const selectedReason = reasons.find(({ id }) => id === reasonId) ?? null;
  const variants = products.flatMap((product) =>
    product.variants.map((variant) => ({
      ...variant,
      productLabel: productLabel(product),
    })),
  );
  const selectedVariant = variants.find(({ id }) => id === variantId) ?? null;
  const values = {
    reason_id: reasonId,
    comment,
    expected_price: expectedPrice,
    where,
    variant_id: variantId,
    back_in_stock_alert: backInStockAlert ? 'true' : 'false',
    recovery_date:
      recoveryPreset === 'custom'
        ? customRecoveryDate
        : recoveryPreset === 'default' &&
            selectedReason?.recovery_delay_days != null
          ? addSaoPauloDays(selectedReason.recovery_delay_days)
          : recoveryPreset === 'none'
            ? ''
            : recoveryPreset
              ? addSaoPauloDays(Number(recoveryPreset))
              : '',
  };
  const validation = lostContactSchema.safeParse(values);
  const requiresVariant = selectedReason?.system_kind === 'unavailable';
  const hasReasonFields =
    selectedReason?.system_kind === 'price' ||
    selectedReason?.system_kind === 'bought_elsewhere' ||
    requiresVariant;
  const canSubmit =
    validation.success &&
    Boolean(selectedReason) &&
    (!requiresVariant || Boolean(selectedVariant));

  useEffect(() => {
    if (!state?.ok || !selectedReason || handledSuccess.current === state) {
      return;
    }
    handledSuccess.current = state;
    onSuccess(selectedReason.id);
  }, [onSuccess, selectedReason, state]);

  function changeReason(nextReasonId: string) {
    const nextReason = reasons.find(({ id }) => id === nextReasonId) ?? null;
    setReasonId(nextReasonId);
    setExpectedPrice('');
    setWhere('');
    setVariantId(
      nextReason?.system_kind === 'unavailable'
        ? (products.find(({ id }) => id === contact.modelId)?.variants[0]?.id ??
            '')
        : '',
    );
    setBackInStockAlert(true);
    setRecoveryPreset(nextReason?.recovery_delay_days != null ? 'default' : '');
    setCustomRecoveryDate('');
    setClientError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const result = lostContactSchema.safeParse(values);
    if (
      !result.success ||
      !selectedReason ||
      (requiresVariant && !selectedVariant)
    ) {
      event.preventDefault();
      setClientError(
        !selectedReason
          ? 'Selecione o motivo da perda.'
          : requiresVariant && !selectedVariant
            ? 'Selecione o modelo e a cor desejados.'
            : result.success
              ? 'Confira os dados da perda.'
              : (result.error.issues[0]?.message ??
                'Confira os dados da perda.'),
      );
      return;
    }
    setClientError(null);
  }

  function recoveryDateForPreset(value: string) {
    if (value === 'default' && selectedReason?.recovery_delay_days != null) {
      return addSaoPauloDays(selectedReason.recovery_delay_days);
    }
    if (value === 'custom') return customRecoveryDate;
    if (/^\d+$/.test(value)) return addSaoPauloDays(Number(value));
    return '';
  }

  const recoveryDate = recoveryDateForPreset(recoveryPreset);
  const error = clientError;

  return (
    <Modal
      cancelDisabled={pending}
      confirmDisabled={pending || !canSubmit}
      confirmForm="lost-contact-form"
      confirmLabel={pending ? 'Salvando…' : 'Marcar como perdido'}
      confirmType="submit"
      onOpenChange={onOpenChange}
      open={open}
      scrollableBody
      subtitle={contactSubtitle(contact)}
      title="Marcar como perdido"
    >
      <form
        action={formAction}
        className="space-y-4"
        id="lost-contact-form"
        onSubmit={handleSubmit}
      >
        <input name="reason_id" type="hidden" value={reasonId} />
        <input name="expected_price" type="hidden" value={expectedPrice} />
        <input name="where" type="hidden" value={where} />
        <input name="variant_id" type="hidden" value={variantId} />
        <input
          name="back_in_stock_alert"
          type="hidden"
          value={backInStockAlert ? 'true' : 'false'}
        />
        <input name="recovery_date" type="hidden" value={recoveryDate} />
        <input name="comment" type="hidden" value={comment} />

        <div className="space-y-2">
          <Label>Motivo *</Label>
          <fieldset
            aria-label="Motivo da perda"
            className="grid gap-2 sm:grid-cols-2"
            role="radiogroup"
          >
            {reasons.map(({ id, label }) => {
              const selected = reasonId === id;
              return (
                <label className="cursor-pointer" key={id}>
                  <input
                    checked={selected}
                    className="peer sr-only"
                    name="reason-choice"
                    onChange={() => changeReason(id)}
                    required
                    type="radio"
                    value={id}
                  />
                  <span
                    className={`flex min-h-10 items-center gap-2 rounded-control bg-branco px-3 py-2 text-[13px] text-marinho transition-colors ${
                      selected ? 'border-2 border-marinho' : 'border border-fio'
                    } peer-focus-visible:ring-2 peer-focus-visible:ring-marinho`}
                  >
                    <span
                      aria-hidden="true"
                      className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border ${
                        selected ? 'border-marinho' : 'border-fio'
                      }`}
                    >
                      {selected ? (
                        <span className="size-2 rounded-full bg-marinho" />
                      ) : null}
                    </span>
                    <span>{label}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>

        {selectedReason ? (
          <section className="space-y-3 rounded-control bg-fundo p-3">
            <h3 className="text-label">
              Para o motivo &quot;{selectedReason.label}&quot;
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {selectedReason.system_kind === 'price' ? (
                <div className="space-y-2">
                  <Label htmlFor="lost-expected-price">
                    Quanto o cliente esperava pagar?
                  </Label>
                  <Input
                    id="lost-expected-price"
                    inputMode="decimal"
                    onChange={(event) => setExpectedPrice(event.target.value)}
                    placeholder="R$ 0,00"
                    value={expectedPrice}
                  />
                </div>
              ) : null}
              {selectedReason.system_kind === 'bought_elsewhere' ? (
                <div className="space-y-2">
                  <Label htmlFor="lost-where">Onde comprou?</Label>
                  <Input
                    id="lost-where"
                    maxLength={200}
                    onChange={(event) => setWhere(event.target.value)}
                    value={where}
                  />
                </div>
              ) : null}
              {requiresVariant ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="lost-variant">
                      Modelo e cor que o cliente queria *
                    </Label>
                    <Select
                      onValueChange={(value) =>
                        setVariantId(value === 'none' ? '' : value)
                      }
                      value={variantId || 'none'}
                    >
                      <SelectTrigger
                        aria-label="Modelo e cor"
                        id="lost-variant"
                      >
                        <SelectValue placeholder="Selecione modelo e cor" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          Selecione modelo e cor
                        </SelectItem>
                        {variants.map((variant) => (
                          <SelectItem key={variant.id} value={variant.id}>
                            {variant.productLabel} · {variant.color}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="flex items-center gap-2 text-body text-marinho">
                    <input
                      checked={backInStockAlert}
                      onChange={(event) =>
                        setBackInStockAlert(event.target.checked)
                      }
                      type="checkbox"
                    />
                    Avisar quando voltar ao estoque
                  </label>
                </div>
              ) : null}

              <div
                className={cn('space-y-2', !hasReasonFields && 'sm:col-span-2')}
              >
                <Label htmlFor="lost-recovery">Retomar contato em</Label>
                <Select
                  onValueChange={(value) => {
                    setRecoveryPreset(value);
                    setCustomRecoveryDate('');
                  }}
                  value={recoveryPreset}
                >
                  <SelectTrigger
                    aria-label="Retomar contato em"
                    id="lost-recovery"
                  >
                    <SelectValue placeholder="Escolha uma data…" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectedReason.recovery_delay_days != null ? (
                      <SelectItem value="default">
                        {dateOptionLabel(selectedReason.recovery_delay_days)}
                      </SelectItem>
                    ) : null}
                    {[7, 15, 30, 60, 90].map((days) => (
                      <SelectItem key={days} value={String(days)}>
                        {dateOptionLabel(days)}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Escolher data…</SelectItem>
                  </SelectContent>
                </Select>
                {recoveryPreset === 'default' &&
                selectedReason.recovery_delay_days != null ? (
                  <p className="text-meta text-texto2">
                    Padrão para &quot;{selectedReason.label}&quot;. Pode mudar.
                  </p>
                ) : null}
                {recoveryPreset === 'custom' ? (
                  <Input
                    aria-label="Data personalizada de retomada"
                    min={saoPauloToday()}
                    onChange={(event) =>
                      setCustomRecoveryDate(event.target.value)
                    }
                    type="date"
                    value={customRecoveryDate}
                  />
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="lost-comment">Comentário (opcional)</Label>
          <textarea
            className="min-h-20 w-full resize-y rounded-control border border-fio bg-fundo px-3 py-2 text-body text-marinho outline-none focus-visible:ring-2 focus-visible:ring-marinho"
            id="lost-comment"
            maxLength={1000}
            onChange={(event) => setComment(event.target.value)}
            placeholder="O que o cliente disse?"
            value={comment}
          />
        </div>

        {error ? (
          <p className="text-sm text-alerta" role="alert">
            {error}
          </p>
        ) : null}

        <InfoStrip>Ao confirmar, o negócio vai para Perdido.</InfoStrip>
      </form>
    </Modal>
  );
}
