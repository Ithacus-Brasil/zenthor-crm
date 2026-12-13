'use server';

import { revalidatePath } from 'next/cache';
import type { FormActionState } from '@/lib/forms';
import { createClient } from '@/lib/supabase/server';
import {
  lostContactSchema,
  moveContactStageSchema,
  wonSaleSchema,
} from '@/lib/pipeline/schemas';
import { mapPipelineRpcError } from '@/lib/pipeline/errors';

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

function revalidatePipelineContact(contactId: string) {
  revalidatePath('/pipeline');
  revalidatePath(`/contatos/${contactId}`);
}

export async function moveContactStageAction(
  contactId: string,
  stageId: string,
): Promise<FormActionState> {
  const result = moveContactStageSchema.safeParse({ contactId, stageId });
  if (!result.success) return { error: 'Selecione uma etapa válida.' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('move_contact_stage', {
    p_contact_id: result.data.contactId,
    p_stage_id: result.data.stageId,
  });
  if (error) {
    return {
      error: mapPipelineRpcError(
        error,
        'Não foi possível mover o negócio.',
        'move',
      ),
    };
  }

  revalidatePipelineContact(result.data.contactId);
  return { ok: true };
}

export async function markWonAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const parsedContactId =
    moveContactStageSchema.shape.contactId.safeParse(contactId);
  const result = wonSaleSchema.safeParse({
    product_id: formValue(formData, 'product_id'),
    variant_id: formValue(formData, 'variant_id'),
    value: formValue(formData, 'value'),
    down_payment: formValue(formData, 'down_payment'),
    payment_method: formValue(formData, 'payment_method'),
    installments: formValue(formData, 'installments'),
    sale_date: formValue(formData, 'sale_date'),
    delivery_type: formValue(formData, 'delivery_type'),
    delivery_date: formValue(formData, 'delivery_date'),
    note: formValue(formData, 'note'),
  });

  if (!parsedContactId.success || !result.success) {
    return {
      error: result.success
        ? 'Contato não encontrado ou sem acesso.'
        : (result.error.issues[0]?.message ?? 'Confira os dados da venda.'),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_won', {
    p_contact_id: parsedContactId.data,
    p_product_id: result.data.product_id,
    p_variant_id: result.data.variant_id,
    p_value: result.data.value,
    p_payment_method: result.data.payment_method,
    p_sale_date: result.data.sale_date,
    p_down_payment: result.data.down_payment ?? undefined,
    p_installments: result.data.installments ?? undefined,
    p_delivery_type: result.data.delivery_type ?? undefined,
    p_delivery_date: result.data.delivery_date ?? undefined,
    p_note: result.data.note || undefined,
  });
  if (error) {
    return {
      error: mapPipelineRpcError(
        error,
        'Não foi possível registrar a venda.',
        'won',
      ),
    };
  }

  revalidatePipelineContact(parsedContactId.data);
  revalidatePath('/estoque');
  return { ok: true };
}

export async function markLostAction(
  contactId: string,
  _previousState: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const parsedContactId =
    moveContactStageSchema.shape.contactId.safeParse(contactId);
  const result = lostContactSchema.safeParse({
    reason_id: formValue(formData, 'reason_id'),
    comment: formValue(formData, 'comment'),
    expected_price: formValue(formData, 'expected_price'),
    where: formValue(formData, 'where'),
    variant_id: formValue(formData, 'variant_id'),
    back_in_stock_alert: formValue(formData, 'back_in_stock_alert'),
    recovery_date: formValue(formData, 'recovery_date'),
  });

  if (!parsedContactId.success || !result.success) {
    return {
      error: result.success
        ? 'Contato não encontrado ou sem acesso.'
        : (result.error.issues[0]?.message ?? 'Confira os dados da perda.'),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_lost', {
    p_contact_id: parsedContactId.data,
    p_reason_id: result.data.reason_id,
    p_comment: result.data.comment || undefined,
    p_expected_price: result.data.expected_price ?? undefined,
    p_where: result.data.where || undefined,
    p_variant_id: result.data.variant_id ?? undefined,
    p_back_in_stock_alert: result.data.back_in_stock_alert,
    p_recovery_date: result.data.recovery_date ?? undefined,
  });
  if (error) {
    return {
      error: mapPipelineRpcError(
        error,
        'Não foi possível marcar o negócio como perdido.',
        'lost',
      ),
    };
  }

  revalidatePipelineContact(parsedContactId.data);
  return { ok: true };
}
