// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import {
  addTagAction,
  updateTagAction,
} from '@/app/(app)/ajustes/pipeline-actions';
import { tagSchema } from '@/lib/settings/schemas';
import tagPalette from '@/lib/tags/tag-palette.json';
import { TagsForm } from './tags-forms';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/app/(app)/ajustes/pipeline-actions', () => ({
  addTagAction: vi.fn(),
  deleteTagAction: vi.fn(),
  updateTagAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

describe('TagsForm', () => {
  it('moves the palette selection with arrow keys and updates its preview', async () => {
    const user = userEvent.setup();
    render(
      <TagsForm
        tags={[
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Cliente',
            color: tagPalette[0]!.value,
          },
        ]}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Ações para Cliente' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));

    const preview = screen.getByTestId('tag-preview');
    const originalPreviewColor = preview.style.backgroundColor;
    expect(preview.textContent).toBe('Cliente');
    expect(originalPreviewColor).not.toBe('');
    expect(screen.getByRole('radiogroup', { name: 'Cor' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Salvar etiqueta' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('radio', { name: 'Marinho' })
        .getAttribute('aria-checked'),
    ).toBe('true');

    await user.click(screen.getByRole('radio', { name: 'Marinho' }));
    await user.keyboard('{ArrowRight}');

    expect(
      screen.getByRole('radio', { name: 'Verde' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen
        .getByRole('radio', { name: 'Marinho' })
        .getAttribute('aria-checked'),
    ).toBe('false');
    expect(preview.style.backgroundColor).not.toBe(originalPreviewColor);
    expect(
      screen
        .getByRole('button', { name: 'Salvar etiqueta' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('requires an off-palette tag to choose a preset before saving', async () => {
    const offPaletteColor = `#${[1, 2, 3]
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')}`;
    const user = userEvent.setup();
    const { container } = render(
      <TagsForm
        tags={[
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Legado',
            color: offPaletteColor,
          },
        ]}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Ações para Legado' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));

    expect(
      (
        screen.getByRole('button', {
          name: 'Salvar etiqueta',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      Array.from(
        screen
          .getAllByRole('radio')
          .map((radio) => radio.getAttribute('aria-checked')),
      ).every((checked) => checked === 'false'),
    ).toBe(true);
    expect(container.querySelector('input[type="color"]')).toBeNull();
  });

  it('matches lowercase stored colors and saves the palette value when renaming', async () => {
    const user = userEvent.setup();
    vi.mocked(updateTagAction).mockResolvedValue({ ok: true });
    render(
      <TagsForm
        tags={[
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Cliente',
            color: '#369a46',
          },
        ]}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Ações para Cliente' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));

    expect(
      screen.getByRole('radio', { name: 'Verde' }).getAttribute('aria-checked'),
    ).toBe('true');
    const nameInput = screen.getByRole('textbox', { name: 'Nome' });
    await user.clear(nameInput);
    await user.type(nameInput, 'Cliente atualizado');
    await user.click(screen.getByRole('button', { name: 'Salvar etiqueta' }));

    await waitFor(() => expect(updateTagAction).toHaveBeenCalledOnce());
    const formData = vi.mocked(updateTagAction).mock.calls[0]?.[2];
    expect(formData?.get('name')).toBe('Cliente atualizado');
    expect(formData?.get('color')).toBe('#369A46');
  });

  it('accepts every preset color in the existing tag schema', () => {
    for (const color of tagPalette) {
      expect(
        tagSchema.safeParse({ name: 'Tag', color: color.value }).success,
      ).toBe(true);
    }
  });

  it('clears the add editor after success and keeps it ready for another tag', async () => {
    const user = userEvent.setup();
    vi.mocked(addTagAction).mockResolvedValue({ ok: true });
    render(<TagsForm tags={[]} />);

    await user.click(
      screen.getByRole('button', { name: 'Adicionar etiqueta' }),
    );
    const nameInput = screen.getByRole('textbox', { name: 'Nome' });
    await user.type(nameInput, 'Novo');
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));

    await waitFor(() => expect((nameInput as HTMLInputElement).value).toBe(''));
    expect(screen.getByRole('radiogroup', { name: 'Cor' })).toBeTruthy();
    expect(addTagAction).toHaveBeenCalledOnce();
  });
});
