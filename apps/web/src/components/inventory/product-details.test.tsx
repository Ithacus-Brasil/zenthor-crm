// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import userEvent from '@testing-library/user-event';
import type { Tables } from '@zenthor/db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ptBR } from '@/lib/i18n/pt-BR';
import { ProductDetails } from './product-details';

const mocks = vi.hoisted(() => ({
  adjustVariantQuantityAction: vi.fn(),
  addVariantAction: vi.fn(),
  deleteVariantAction: vi.fn(),
  refresh: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  updateProductPriceAction: vi.fn(),
  updateVariantAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/estoque/actions', () => ({
  adjustVariantQuantityAction: mocks.adjustVariantQuantityAction,
  addVariantAction: mocks.addVariantAction,
  deleteVariantAction: mocks.deleteVariantAction,
  updateProductPriceAction: mocks.updateProductPriceAction,
  updateVariantAction: mocks.updateVariantAction,
}));

vi.mock('@/components/inventory/media-gallery', () => ({
  InventoryGallery: () => null,
}));

vi.mock('@/components/inventory/product-form', () => ({
  ProductForm: () => null,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const productId = '11111111-1111-4111-8111-111111111111';
const variantId = '22222222-2222-4222-8222-222222222222';

const product = {
  id: productId,
  brand: 'Zenthor',
  model: 'ZTX',
  version: null,
  price: 10000,
  active: true,
  default_payment_condition: null,
  battery_type: null,
  battery_removable: null,
  battery_voltage_v: null,
  battery_capacity_ah: null,
  range_km: null,
  charge_cost_brl: null,
  top_speed_kmh: null,
  charge_time: null,
  brakes: null,
  suspension: null,
  power_w: null,
  wheel_size: null,
  included_items: [],
} as unknown as Tables<'products'>;

const variant = {
  id: variantId,
  product_id: productId,
  color: 'Preto',
  color_hex: '#000000',
  quantity: 3,
} as Tables<'product_variants'>;

function renderProductDetails(
  productOverrides: Partial<Tables<'products'>> = {},
) {
  const props: ComponentProps<typeof ProductDetails> = {
    canEditPrice: false,
    editable: true,
    historyError: false,
    mediaError: false,
    mediaGroups: [],
    movements: [],
    product: { ...product, ...productOverrides },
    variantsError: false,
    variants: [variant],
  };

  return render(
    <TooltipProvider>
      <ProductDetails {...props} />
    </TooltipProvider>,
  );
}

describe('ProductDetails stock refresh', () => {
  it('refreshes after a stale stock result', async () => {
    mocks.adjustVariantQuantityAction.mockResolvedValue({
      error: ptBR.inventory.colors.staleStockError,
    });
    renderProductDetails();

    await userEvent.setup().click(
      screen.getByRole('button', {
        name: `${ptBR.inventory.colors.decrease} Preto`,
      }),
    );

    await waitFor(() => {
      expect(mocks.notifyError).toHaveBeenCalledWith(
        ptBR.inventory.colors.staleStockError,
      );
      expect(mocks.refresh).toHaveBeenCalledOnce();
    });
    expect(mocks.notifyError.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      mocks.refresh.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('refreshes when a stock update throws', async () => {
    mocks.adjustVariantQuantityAction.mockRejectedValue(new Error('offline'));
    renderProductDetails();

    await userEvent.setup().click(
      screen.getByRole('button', {
        name: `${ptBR.inventory.colors.decrease} Preto`,
      }),
    );

    await waitFor(() => {
      expect(mocks.notifyError).toHaveBeenCalledWith(
        ptBR.inventory.colors.error,
      );
      expect(mocks.refresh).toHaveBeenCalledOnce();
    });
  });
});

describe('ProductDetails specification sheet', () => {
  function specRow(label: string) {
    const term = screen.getByText(label, { selector: 'dt' });
    return term.parentElement?.querySelector('dd')?.textContent ?? null;
  }

  it('shows the structured specs the AI uses', () => {
    renderProductDetails({
      charge_cost_brl: 2,
      max_load_kg: 200,
      ip_rating: 'IP67',
      has_bluetooth: true,
      accepts_financing: true,
      features: ['Alarme', 'NFC', ' Alarme ', ''],
    });

    expect(specRow(ptBR.inventory.specifications.maxLoad)).toBe('200 kg');
    expect(specRow(ptBR.inventory.specifications.chargeCost)).toBe(
      'R$\u00a02,00',
    );
    expect(specRow(ptBR.inventory.specifications.ipRating)).toBe('IP67');
    expect(specRow(ptBR.inventory.specifications.bluetooth)).toBe('sim');
    expect(specRow(ptBR.inventory.specifications.financing)).toBe('aceita');

    const features = screen.getByText(ptBR.inventory.specifications.features, {
      selector: 'dt',
    }).parentElement;
    expect(
      Array.from(features?.querySelectorAll('li') ?? []).map(
        (item) => item.textContent,
      ),
    ).toEqual(['Alarme', 'NFC']);
    expect(screen.queryByText(ptBR.inventory.noSpecifications)).toBeNull();
  });

  it('shows Bluetooth as absent only when it is known', () => {
    renderProductDetails({ has_bluetooth: false });

    expect(specRow(ptBR.inventory.specifications.bluetooth)).toBe('não');
  });

  it('hides unknown specs, financing off and empty equipment', () => {
    renderProductDetails({
      max_load_kg: null,
      ip_rating: '  ',
      has_bluetooth: null,
      accepts_financing: false,
      features: [],
    });

    for (const label of [
      ptBR.inventory.specifications.maxLoad,
      ptBR.inventory.specifications.ipRating,
      ptBR.inventory.specifications.bluetooth,
      ptBR.inventory.specifications.financing,
      ptBR.inventory.specifications.features,
    ]) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.getByText(ptBR.inventory.noSpecifications)).toBeTruthy();
  });
});
