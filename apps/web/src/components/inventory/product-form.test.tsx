// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { ProductForm } from './product-form';

const mocks = vi.hoisted(() => ({
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

vi.mock('@/app/(app)/estoque/actions', () => ({
  createProductAction: mocks.createProduct,
  updateProductAction: mocks.updateProduct,
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: mocks.notifyError,
    success: mocks.notifySuccess,
  },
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

function renderProductForm() {
  const result = render(<ProductForm canEditPrice editable />);
  const form = result.container.querySelector('form');

  if (!form) throw new Error('Product form was not rendered');

  return { ...result, form };
}

describe('ProductForm action feedback', () => {
  it('shows server errors in a toast when creating a model', async () => {
    mocks.createProduct.mockResolvedValue({
      error: 'Não foi possível cadastrar o modelo.',
    });
    const { form } = renderProductForm();

    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.notifyError).toHaveBeenCalledWith(
        'Não foi possível cadastrar o modelo.',
      );
    });
    expect(mocks.notifyError).toHaveBeenCalledOnce();
    expect(mocks.notifySuccess).not.toHaveBeenCalled();
  });

  it('focuses and scrolls the first invalid field into view', async () => {
    mocks.createProduct.mockResolvedValue({
      fieldErrors: {
        brand: ['Informe a marca.'],
        model: ['Informe o modelo.'],
      },
    });
    const { form } = renderProductForm();
    const brand = screen.getByRole('textbox', { name: 'Marca' });
    const focus = vi.spyOn(brand, 'focus');
    const scrollIntoView = vi.fn();
    Object.defineProperty(brand, 'scrollIntoView', { value: scrollIntoView });

    fireEvent.submit(form);

    await waitFor(() => expect(focus).toHaveBeenCalledOnce());
    expect(brand.getAttribute('aria-invalid')).toBe('true');
    expect(brand.getAttribute('aria-describedby')).toBe('brand-error');
    expect(screen.getByText('Informe a marca.')).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(mocks.notifyError).not.toHaveBeenCalled();
  });
});
