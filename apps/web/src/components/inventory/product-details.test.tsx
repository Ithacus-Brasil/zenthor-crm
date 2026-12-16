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

function renderProductDetails() {
  const props: ComponentProps<typeof ProductDetails> = {
    canEditPrice: false,
    editable: true,
    historyError: false,
    mediaError: false,
    mediaGroups: [],
    movements: [],
    product,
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
