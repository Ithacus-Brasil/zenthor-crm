// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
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

function renderProductForm(
  product?: ComponentProps<typeof ProductForm>['product'],
) {
  const result = render(
    <ProductForm canEditPrice editable product={product} />,
  );
  const form = result.container.querySelector('form');

  if (!form) throw new Error('Product form was not rendered');

  return { ...result, form };
}

describe('ProductForm action feedback', () => {
  it('renders the optional charge-cost field with cent precision', () => {
    renderProductForm();

    const chargeCost = screen.getByRole('spinbutton', {
      name: 'Custo aproximado por carga (R$)',
    }) as HTMLInputElement;

    expect(chargeCost.min).toBe('0');
    expect(chargeCost.max).toBe('999999.99');
    expect(chargeCost.step).toBe('0.01');
    expect(chargeCost.required).toBe(false);
  });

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

  it('shows update validation errors in a toast', async () => {
    const product = {
      id: '11111111-1111-4111-8111-111111111111',
      brand: 'Zenthor',
      model: 'ZTX Pro',
      included_items: [],
    } as unknown as NonNullable<ComponentProps<typeof ProductForm>['product']>;
    mocks.updateProduct.mockResolvedValue({
      error: 'Informe a marca.',
      fieldErrors: { brand: ['Informe a marca.'] },
    });
    const { form } = renderProductForm(product);
    const brand = screen.getByRole('textbox', { name: 'Marca' });
    Object.defineProperty(brand, 'scrollIntoView', { value: vi.fn() });

    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.updateProduct).toHaveBeenCalledOnce();
      expect(mocks.notifyError).toHaveBeenCalledWith('Informe a marca.');
    });
    expect(mocks.notifyError).toHaveBeenCalledOnce();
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

  it('blocks number inputs with badInput and shows a field error', async () => {
    const { form } = renderProductForm();
    const power = form.querySelector<HTMLInputElement>('input[name="power_w"]');
    if (!power) throw new Error('Power input was not rendered');
    const focus = vi.spyOn(power, 'focus');
    const scrollIntoView = vi.fn();
    Object.defineProperty(power, 'scrollIntoView', { value: scrollIntoView });
    const validity = vi.spyOn(power, 'validity', 'get');
    validity.mockReturnValue({ badInput: true } as ValidityState);

    fireEvent.submit(form);

    await waitFor(() => {
      expect(power.getAttribute('aria-invalid')).toBe('true');
    });
    expect(mocks.createProduct).not.toHaveBeenCalled();
    expect(screen.getByText('Número inválido.')).toBeTruthy();
    expect(power.getAttribute('aria-describedby')).toBe('power_w-error');
    expect(mocks.notifyError).toHaveBeenCalledWith('Número inválido.');
    expect(focus).toHaveBeenCalledOnce();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  });

  it('keeps only currently invalid fields after another badInput submit', async () => {
    const { form } = renderProductForm();
    const power = form.querySelector<HTMLInputElement>('input[name="power_w"]');
    const topSpeed = form.querySelector<HTMLInputElement>(
      'input[name="top_speed_kmh"]',
    );
    if (!power || !topSpeed) throw new Error('Number inputs were not rendered');
    const powerScrollIntoView = vi.fn();
    const topSpeedScrollIntoView = vi.fn();
    Object.defineProperty(power, 'scrollIntoView', {
      value: powerScrollIntoView,
    });
    Object.defineProperty(topSpeed, 'scrollIntoView', {
      value: topSpeedScrollIntoView,
    });
    const powerValidity = vi.spyOn(power, 'validity', 'get');
    const topSpeedValidity = vi.spyOn(topSpeed, 'validity', 'get');
    powerValidity.mockReturnValue({ badInput: true } as ValidityState);
    topSpeedValidity.mockReturnValue({ badInput: true } as ValidityState);

    fireEvent.submit(form);

    await waitFor(() => {
      expect(power.getAttribute('aria-invalid')).toBe('true');
      expect(topSpeed.getAttribute('aria-invalid')).toBe('true');
    });

    power.value = '72';
    powerValidity.mockReturnValue({ badInput: false } as ValidityState);
    fireEvent.submit(form);

    await waitFor(() => {
      expect(power.getAttribute('aria-invalid')).toBeNull();
      expect(topSpeed.getAttribute('aria-invalid')).toBe('true');
    });
    expect(screen.getAllByText('Número inválido.')).toHaveLength(1);
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it('clears badInput errors on the next valid submit', async () => {
    const { form } = renderProductForm();
    const power = form.querySelector<HTMLInputElement>('input[name="power_w"]');
    if (!power) throw new Error('Power input was not rendered');
    const scrollIntoView = vi.fn();
    Object.defineProperty(power, 'scrollIntoView', { value: scrollIntoView });
    const validity = vi.spyOn(power, 'validity', 'get');
    validity.mockReturnValue({ badInput: true } as ValidityState);

    fireEvent.submit(form);

    await waitFor(() => {
      expect(power.getAttribute('aria-invalid')).toBe('true');
    });

    mocks.createProduct.mockResolvedValue({ ok: true });
    validity.mockReturnValue({ badInput: false } as ValidityState);
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.createProduct).toHaveBeenCalledOnce();
      expect(power.getAttribute('aria-invalid')).toBeNull();
    });
    expect(screen.queryByText('Número inválido.')).toBeNull();
  });

  it('shows the spec fields and posts the spec marker', async () => {
    const product = {
      id: '11111111-1111-4111-8111-111111111111',
      brand: 'Zenthor',
      model: 'ZTX Pro',
      included_items: [],
      max_load_kg: 150,
      ip_rating: 'IPX5',
      has_bluetooth: true,
      accepts_financing: true,
      features: ['Alarme', 'Ré'],
    } as unknown as NonNullable<ComponentProps<typeof ProductForm>['product']>;
    mocks.updateProduct.mockResolvedValue({ ok: true });
    const { form } = renderProductForm(product);

    expect(
      form.querySelector<HTMLInputElement>('input[name="max_load_kg"]')?.value,
    ).toBe('150');
    expect(
      form.querySelector<HTMLInputElement>('input[name="ip_rating"]')?.value,
    ).toBe('IPX5');
    expect(
      screen.getByRole('textbox', { name: 'Equipamentos' }),
    ).toHaveProperty('value', 'Alarme\nRé');
    expect(
      screen.getByRole('checkbox', { name: 'Aceita financiamento' }),
    ).toHaveProperty('ariaChecked', 'true');

    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.updateProduct).toHaveBeenCalledOnce();
    });
    const formData = mocks.updateProduct.mock.calls[0]?.find(
      (arg: unknown): arg is FormData => arg instanceof FormData,
    );
    expect(formData?.get('spec_fields')).toBe('1');
    expect(formData?.get('has_bluetooth')).toBe('true');
    expect(formData?.get('accepts_financing')).toBe('true');
  });
});
