import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  markLostAction,
  markWonAction,
  moveContactStageAction,
} from './actions';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
}));

const contactId = '550e8400-e29b-41d4-a716-446655440000';
const optionId = '550e8400-e29b-41d4-a716-446655440001';

function wonFormData() {
  const formData = new FormData();
  formData.set('product_id', optionId);
  formData.set('variant_id', optionId);
  formData.set('value', 'R$ 100,00');
  formData.set('down_payment', '');
  formData.set('payment_method', 'pix');
  formData.set('installments', '');
  formData.set('sale_date', '2026-06-10');
  formData.set('delivery_type', '');
  formData.set('delivery_date', '');
  formData.set('note', '');
  return formData;
}

function lostFormData() {
  const formData = new FormData();
  formData.set('reason_id', optionId);
  formData.set('comment', '');
  formData.set('expected_price', '');
  formData.set('where', '');
  formData.set('variant_id', '');
  formData.set('back_in_stock_alert', 'true');
  formData.set('recovery_date', '');
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
  mocks.rpc.mockResolvedValue({ error: null });
});

describe('pipeline server actions', () => {
  it('maps stage movement RPC errors to the existing pt-BR copy', async () => {
    mocks.rpc.mockResolvedValueOnce({
      error: {
        code: '22023',
        message: 'Use mark_won or mark_lost for terminal stages',
      },
    });

    await expect(moveContactStageAction(contactId, optionId)).resolves.toEqual({
      error: 'Use Marcar como ganho/perdido para esta etapa.',
    });
  });

  it('maps out-of-stock sale errors to the required message', async () => {
    mocks.rpc.mockResolvedValueOnce({
      error: {
        code: '23514',
        message: 'product_variants_quantity_nonnegative',
      },
    });

    await expect(
      markWonAction(contactId, null, wonFormData()),
    ).resolves.toEqual({
      error:
        'Essa cor está sem estoque. Atualize o estoque ou escolha outra cor.',
    });
  });

  it('passes delivery date and note to mark_won', async () => {
    const formData = wonFormData();
    formData.set('delivery_date', '2026-06-15');
    formData.set('note', 'Entrega combinada');

    await expect(markWonAction(contactId, null, formData)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      'mark_won',
      expect.objectContaining({
        p_delivery_date: '2026-06-15',
        p_note: 'Entrega combinada',
      }),
    );
  });

  it('passes custom payment method keys to mark_won', async () => {
    const formData = wonFormData();
    formData.set('payment_method', 'custom_bank_transfer');

    await expect(markWonAction(contactId, null, formData)).resolves.toEqual({
      ok: true,
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      'mark_won',
      expect.objectContaining({
        p_payment_method: 'custom_bank_transfer',
      }),
    );
  });

  it('maps a disabled payment method error to the existing copy', async () => {
    mocks.rpc.mockResolvedValueOnce({
      error: {
        code: '22023',
        message: 'Payment method is not available',
      },
    });

    await expect(
      markWonAction(contactId, null, wonFormData()),
    ).resolves.toEqual({
      error: 'Selecione a forma de pagamento.',
    });
  });

  it('maps unavailable-reason RPC errors to pt-BR', async () => {
    mocks.rpc.mockResolvedValueOnce({
      error: {
        code: '22023',
        message: 'Variant is required for unavailable reason',
      },
    });

    await expect(
      markLostAction(contactId, null, lostFormData()),
    ).resolves.toEqual({
      error: 'Selecione o modelo e a cor desejados.',
    });
  });
});
