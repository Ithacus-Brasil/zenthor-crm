// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryGallery } from './media-gallery';

const { reorderProductMediaAction } = vi.hoisted(() => ({
  reorderProductMediaAction: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/app/(app)/estoque/media-actions', () => ({
  deleteProductMediaAction: vi.fn(),
  registerProductMediaAction: vi.fn(),
  reorderProductMediaAction,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(),
}));

afterEach(() => {
  cleanup();
  reorderProductMediaAction.mockClear();
});

describe('InventoryGallery keyboard reorder', () => {
  it('moves a photo with arrows and makes it principal with Home', async () => {
    const user = userEvent.setup();
    const groups = [
      {
        key: 'variant-black',
        label: 'Preta',
        items: [
          { id: 'media-1', kind: 'image', signedUrl: '/one.png' },
          { id: 'media-2', kind: 'image', signedUrl: '/two.png' },
          { id: 'media-3', kind: 'image', signedUrl: '/three.png' },
        ],
      },
    ];

    render(
      <InventoryGallery
        editable
        groups={groups as never}
        productId="00000000-0000-4000-8000-000000000001"
        productModel="ZTX"
      />,
    );

    const second = screen.getByRole('button', {
      name: 'Mover foto 2 de 3',
    });
    second.focus();
    await user.keyboard('{ArrowLeft}');
    expect(reorderProductMediaAction).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaIds: ['media-2', 'media-1', 'media-3'],
      }),
    );

    second.focus();
    await user.keyboard('{Home}');
    expect(reorderProductMediaAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mediaIds: ['media-2', 'media-1', 'media-3'],
      }),
    );
    expect(screen.getByText('Foto movida para a posição 1')).toBeTruthy();
  });
});
