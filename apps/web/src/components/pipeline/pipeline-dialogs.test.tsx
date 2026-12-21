// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentMethodsProvider } from '@/components/pipeline/payment-methods-provider';
import type {
  PipelineCardData,
  PipelineLostReasonOption,
  PipelineProductOption,
} from '@/lib/pipeline/page-data';
import type { PipelinePaymentMethod } from '@/lib/pipeline/payment-methods';
import { LostDialog } from './lost-dialog';
import { WonDialog } from './won-dialog';

vi.mock('@/app/(app)/pipeline/actions', () => ({
  markLostAction: vi.fn().mockResolvedValue(null),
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
      {
        id: '550e8400-e29b-41d4-a716-446655440003',
        color: 'Preto',
        quantity: 0,
      },
    ],
  },
];

const paymentMethods: PipelinePaymentMethod[] = [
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
    key: 'down_payment_card',
    label: 'Entrada + cartão',
    requires_down_payment: true,
    allows_installments: true,
  },
];

const reasons: PipelineLostReasonOption[] = [
  {
    id: '550e8400-e29b-41d4-a716-446655440004',
    label: 'Preço',
    system_kind: 'price',
    recovery_delay_days: 7,
    position: 1,
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440005',
    label: 'Indisponível',
    system_kind: 'unavailable',
    recovery_delay_days: null,
    position: 2,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('WonDialog', () => {
  it('disables out-of-stock colors and card installments until a card is selected', async () => {
    const user = userEvent.setup();
    render(
      <PaymentMethodsProvider methods={paymentMethods}>
        <WonDialog
          contact={contact}
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
          open
          products={products}
        />
      </PaymentMethodsProvider>,
    );

    expect(screen.getByRole('status').textContent).toContain(
      'estoque da ZTX Azul passa de 2 para 1',
    );
    const colorTrigger = screen.getByRole('combobox', { name: 'Cor' });
    await user.click(colorTrigger);
    expect(
      screen
        .getByRole('option', { name: 'Preto · sem estoque' })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('combobox', { name: 'Parcelas' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Pix' }).getAttribute('aria-pressed'),
    ).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Cartão de crédito' }));
    expect(
      screen
        .getByRole('combobox', { name: 'Parcelas' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('requires an entry for the entry-plus-card method', async () => {
    const user = userEvent.setup();
    render(
      <PaymentMethodsProvider methods={paymentMethods}>
        <WonDialog
          contact={contact}
          onOpenChange={vi.fn()}
          onSuccess={vi.fn()}
          open
          products={products}
        />
      </PaymentMethodsProvider>,
    );

    const confirmButton = screen.getByRole('button', {
      name: 'Confirmar venda',
    });
    await user.click(screen.getByRole('button', { name: 'Entrada + cartão' }));
    expect(confirmButton.hasAttribute('disabled')).toBe(true);

    await user.type(screen.getByLabelText('Entrada'), 'R$ 100,00');
    expect(confirmButton.hasAttribute('disabled')).toBe(false);
  });
});

describe('LostDialog', () => {
  it('shows reason-specific fields and the default recovery preset', async () => {
    const user = userEvent.setup();
    render(
      <LostDialog
        contact={contact}
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        products={products}
        reasons={reasons}
      />,
    );

    await user.click(screen.getByRole('radio', { name: 'Preço' }));
    const selectedReason = screen.getByRole('radio', {
      name: 'Preço',
    }) as HTMLInputElement;
    expect(selectedReason.checked).toBe(true);
    expect(selectedReason.nextElementSibling?.className).toContain(
      'peer-checked:border-marinho',
    );
    expect(selectedReason.nextElementSibling?.className).toContain(
      'peer-checked:bg-faixa/45',
    );
    expect(
      screen.getByLabelText('Quanto o cliente esperava pagar?'),
    ).not.toBeNull();
    expect(screen.getByText(/Padrão para "Preço"/)).not.toBeNull();
    expect(
      screen.getByText('Ao confirmar, o negócio vai para Perdido.'),
    ).not.toBeNull();
    expect(screen.queryByText(/o CRM cria uma tarefa/i)).toBeNull();

    await user.click(screen.getByRole('radio', { name: 'Indisponível' }));
    expect(
      screen.queryByLabelText('Quanto o cliente esperava pagar?'),
    ).toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Modelo e cor' }),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('checkbox', {
          name: 'Avisar quando voltar ao estoque',
        })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen.getByRole('combobox', { name: 'Retomar contato em' }).textContent,
    ).toContain('Escolha uma data');
  });

  it('requires a variant for unavailable when there is no contact model preset', async () => {
    const user = userEvent.setup();
    render(
      <LostDialog
        contact={{ ...contact, modelId: null }}
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        products={products}
        reasons={[reasons[1]!]}
      />,
    );

    await user.click(screen.getByRole('radio', { name: 'Indisponível' }));
    const submit = screen.getByRole('button', { name: 'Marcar como perdido' });
    expect(submit.hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('combobox', { name: 'Modelo e cor' }));
    await user.click(
      screen.getByRole('option', { name: 'Zenth ZTX Premium · Azul' }),
    );
    expect(submit.hasAttribute('disabled')).toBe(false);
  });

  it('distinguishes versions that share a color in the variant picker', async () => {
    const user = userEvent.setup();
    const sportVariantId = '550e8400-e29b-41d4-a716-446655440007';
    render(
      <LostDialog
        contact={{ ...contact, modelId: null }}
        onOpenChange={vi.fn()}
        onSuccess={vi.fn()}
        open
        products={[
          products[0]!,
          {
            id: '550e8400-e29b-41d4-a716-446655440006',
            brand: 'Zenth',
            model: 'ZTX',
            version: 'Sport',
            price: 10000,
            variants: [{ id: sportVariantId, color: 'Azul', quantity: 1 }],
          },
        ]}
        reasons={[reasons[1]!]}
      />,
    );

    await user.click(screen.getByRole('radio', { name: 'Indisponível' }));
    await user.click(screen.getByRole('combobox', { name: 'Modelo e cor' }));

    expect(
      screen.getByRole('option', { name: 'Zenth ZTX Premium · Azul' }),
    ).not.toBeNull();
    await user.click(
      screen.getByRole('option', { name: 'Zenth ZTX Sport · Azul' }),
    );
    expect(
      (document.querySelector('input[name="variant_id"]') as HTMLInputElement)
        .value,
    ).toBe(sportVariantId);
  });
});
