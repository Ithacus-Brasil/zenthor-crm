// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markWonAction } from '@/app/(app)/pipeline/actions';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import type {
  PipelineCardData,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';
import type { PipelinePaymentMethod } from '@/lib/pipeline/payment-methods';
import { WonDialog } from './won-dialog';

vi.mock('@/app/(app)/pipeline/actions', () => ({
  markWonAction: vi.fn().mockResolvedValue(null),
}));

const contact: PipelineCardData = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  name: 'Ana Costa',
  phone: '+5511999999999',
  stageId: 'stage-new',
  stageEnteredAt: null,
  assigneeKind: 'ai',
  assigneeName: null,
  sourceLabel: null,
  modelId: '550e8400-e29b-41d4-a716-446655440001',
  model: 'ZTX',
  conversation: null,
};

const products: PipelineProductOption[] = [
  {
    id: '550e8400-e29b-41d4-a716-446655440001',
    brand: 'Zenth',
    model: 'ZTX',
    version: 'Premium',
    price: 10000,
    variants: [
      {
        id: '550e8400-e29b-41d4-a716-446655440002',
        color: 'Azul',
        quantity: 2,
      },
    ],
  },
];

const defaultPaymentMethods: PipelinePaymentMethod[] = [
  {
    key: 'credit_card',
    label: 'Cartão de crédito',
    requires_down_payment: false,
    allows_installments: true,
  },
  {
    key: 'pix',
    label: 'Pix',
    requires_down_payment: false,
    allows_installments: false,
  },
  {
    key: 'cash',
    label: 'Dinheiro',
    requires_down_payment: false,
    allows_installments: false,
  },
  {
    key: 'down_payment_card',
    label: 'Entrada + cartão',
    requires_down_payment: true,
    allows_installments: true,
  },
];

function renderWonDialog(methods = defaultPaymentMethods) {
  return render(
    <PaymentMethodsProvider methods={methods}>
      <WonDialog
        contact={contact}
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        products={products}
      />
    </PaymentMethodsProvider>,
  );
}

// The delivery date must not be in the past, so the test uses a date
// relative to today instead of a fixed one.
function futureDateInput(daysAhead: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('WonDialog', () => {
  it('submits every action field, including delivery date and note', async () => {
    const user = userEvent.setup();
    const deliveryDate = futureDateInput(7);
    vi.mocked(markWonAction).mockClear();
    renderWonDialog();

    await user.click(screen.getByRole('button', { name: 'Pix' }));
    fireEvent.change(screen.getByLabelText('Data da entrega'), {
      target: { value: deliveryDate },
    });
    await user.type(
      screen.getByLabelText('Observação'),
      'Entrega combinada para 20/12',
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar venda' }));

    await waitFor(() => expect(markWonAction).toHaveBeenCalledOnce());
    const submittedFormData = vi.mocked(markWonAction).mock.calls[0]?.[2];
    expect(submittedFormData).toBeInstanceOf(FormData);
    for (const field of [
      'product_id',
      'variant_id',
      'value',
      'down_payment',
      'payment_method',
      'installments',
      'sale_date',
      'delivery_type',
      'delivery_date',
      'note',
    ]) {
      expect(submittedFormData?.has(field)).toBe(true);
    }
    expect(submittedFormData?.get('delivery_date')).toBe(deliveryDate);
    expect(submittedFormData?.get('note')).toBe('Entrega combinada para 20/12');
  });

  it('shows custom methods and fields according to their flags', async () => {
    const user = userEvent.setup();
    const customMethods: PipelinePaymentMethod[] = [
      {
        key: 'custom_entry',
        label: 'Transferência com entrada',
        requires_down_payment: true,
        allows_installments: false,
      },
      {
        key: 'custom_installments',
        label: 'Cartão personalizado',
        requires_down_payment: false,
        allows_installments: true,
      },
    ];
    renderWonDialog(customMethods);

    expect(
      screen.getByRole('button', { name: 'Transferência com entrada' }),
    ).not.toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Transferência com entrada' }),
    );
    expect(screen.getByLabelText('Entrada')).not.toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Parcelas' })).toBeNull();

    await user.click(
      screen.getByRole('button', { name: 'Cartão personalizado' }),
    );
    expect(screen.getByLabelText('Entrada')).not.toBeNull();
    expect(
      screen.getByText('Deixe em branco se não houve entrada'),
    ).not.toBeNull();
    expect(screen.getByRole('combobox', { name: 'Parcelas' })).not.toBeNull();
  });
});
