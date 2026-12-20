// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ProductCreatePageForm } from './product-create-page-form';
import { productSchema } from '@/lib/inventory/schemas';

const mocks = vi.hoisted(() => ({
  onSubmit: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock('@/components/app/unsaved-changes-guard', () => ({
  UnsavedChangesGuard: ({ dirty }: { dirty: boolean }) => `dirty:${dirty}`,
}));

vi.mock('@/components/forms/use-form-action', () => ({
  useFormAction: () => [null, mocks.onSubmit, false],
}));

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserverMock {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('product create page form', () => {
  it('shows both cards and submits an inactive value from the header toggle', () => {
    render(<ProductCreatePageForm canEditPrice />);

    expect(screen.getByRole('heading', { name: 'Ficha técnica' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Preço e pagamento' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Criar modelo' })).toBeTruthy();

    fireEvent.click(screen.getByRole('switch', { name: 'Modelo ativo' }));
    expect(screen.getByText('dirty:true')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Marca' }), {
      target: { value: 'Zenthor' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Modelo' }), {
      target: { value: 'ZTX' },
    });

    const form = document.getElementById('new-product-form');
    if (!(form instanceof HTMLFormElement)) {
      throw new Error('Product creation form is missing.');
    }
    const formData = new FormData(form);

    expect(formData.get('active')).toBe('');
    const result = productSchema.safeParse(
      Object.fromEntries(formData.entries()),
    );

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.active).toBe(false);
  });

  it('does not render a price field without price permission', () => {
    render(<ProductCreatePageForm canEditPrice={false} />);

    expect(screen.queryByRole('textbox', { name: 'Preço' })).toBeNull();
  });
});
