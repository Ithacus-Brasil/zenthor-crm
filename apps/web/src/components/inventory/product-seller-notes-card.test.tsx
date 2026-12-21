// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductSellerNotesCard } from './product-seller-notes-card';
import { ptBR } from '@/lib/i18n/pt-BR';

const mocks = vi.hoisted(() => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  refresh: vi.fn(),
  saveProductSellerNotes: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  saveProductSellerNotesAction: mocks.saveProductSellerNotes,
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

describe('ProductSellerNotesCard', () => {
  it('shows the note, disables unchanged saves, and saves one product row', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    render(
      <ProductSellerNotesCard
        initialNotes="Autonomia ampla"
        productId={productId}
      />,
    );

    const textarea = screen.getByRole('textbox', {
      name: ptBR.inventory.productSellerNotes.title,
    }) as HTMLTextAreaElement;
    const saveButton = screen.getByRole('button', {
      name: 'Salvar',
    }) as HTMLButtonElement;

    expect(textarea.value).toBe('Autonomia ampla');
    expect(textarea.maxLength).toBe(1500);
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(textarea, {
      target: { value: 'Motor robusto para subidas.' },
    });
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(saveButton);
      await Promise.resolve();
    });

    expect(mocks.saveProductSellerNotes).toHaveBeenCalledWith([
      {
        product_id: productId,
        notes: 'Motor robusto para subidas.',
      },
    ]);
    expect(mocks.notifySuccess).toHaveBeenCalledWith(
      ptBR.aiSettings.common.saveSuccess,
    );
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});
