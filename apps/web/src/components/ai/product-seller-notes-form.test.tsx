// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductSellerNotesForm } from './product-seller-notes-form';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  refresh: vi.fn(),
  saveProductSellerNotes: vi.fn(),
  setAiEnabled: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  saveProductSellerNotesAction: mocks.saveProductSellerNotes,
  setAiEnabledAction: mocks.setAiEnabled,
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

beforeEach(() => {
  mocks.saveProductSellerNotes.mockResolvedValue({ ok: true });
});

describe('ProductSellerNotesForm', () => {
  it('saves the whole form after a change and shows success feedback', async () => {
    render(
      <ProductSellerNotesForm
        products={[
          {
            productId: '11111111-1111-4111-8111-111111111111',
            label: 'Zenthor ZTX',
            notes: 'Autonomia ampla',
          },
          {
            productId: '22222222-2222-4222-8222-222222222222',
            label: 'Zenthor ZTX Pro',
            notes: '',
          },
        ]}
        enabled={false}
        updatedLabel="Última alteração: Sistema, hoje às 08:00"
      />,
    );

    expect(
      screen.getByText(
        'O que faz cada modelo especial, na visão de quem vende. A IA usa como contexto para entender o modelo e não copia o texto.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Última alteração: Sistema, hoje às 08:00'),
    ).toBeTruthy();

    const saveButton = screen.getByRole('button', {
      name: 'Salvar alterações',
    }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    const firstTextarea = screen.getByLabelText(
      'Diferencial do modelo: Zenthor ZTX',
    ) as HTMLTextAreaElement;
    expect(firstTextarea.maxLength).toBe(1500);
    fireEvent.change(firstTextarea, {
      target: { value: 'Motor robusto para subidas.' },
    });
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(saveButton);
      await Promise.resolve();
    });

    expect(mocks.saveProductSellerNotes).toHaveBeenCalledWith([
      {
        product_id: '11111111-1111-4111-8111-111111111111',
        notes: 'Motor robusto para subidas.',
      },
      {
        product_id: '22222222-2222-4222-8222-222222222222',
        notes: '',
      },
    ]);
    expect(mocks.notifySuccess).toHaveBeenCalledWith(
      ptBR.aiSettings.common.saveSuccess,
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('shows the empty state when there are no active products', () => {
    render(
      <ProductSellerNotesForm
        products={[]}
        enabled={false}
        updatedLabel="Última alteração: Sistema, hoje às 08:00"
      />,
    );

    expect(screen.getByText('Nenhum modelo ativo no Estoque.')).toBeTruthy();
  });
});
