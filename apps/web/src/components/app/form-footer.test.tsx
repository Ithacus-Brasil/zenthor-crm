// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FormFooter } from './form-footer';

afterEach(() => {
  cleanup();
});

describe('FormFooter', () => {
  it('renders a guarded cancel link and a loading submit button', () => {
    const { container } = render(
      <FormFooter
        cancelHref="/estoque"
        form="new-product"
        pending
        submitLabel="Salvar modelo"
      />,
    );

    const cancel = screen.getByRole('link', { name: 'Cancelar' });
    const submit = screen.getByRole('button', { name: 'Salvar modelo' });
    const footer = container.querySelector('[data-slot="form-footer"]');

    expect(cancel.getAttribute('href')).toBe('/estoque');
    expect(submit.getAttribute('form')).toBe('new-product');
    expect(submit.getAttribute('aria-busy')).toBe('true');
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(footer?.className).toContain('sticky');
    expect(footer?.className).toContain('-bottom-10');
    expect(footer?.className).toContain('-mb-10');
    expect(footer?.className).toContain('h-16');
  });

  it('can be hidden and rendered statically in the gallery', () => {
    const { container, rerender } = render(
      <FormFooter
        cancelHref="/estoque"
        pending={false}
        submitLabel="Salvar"
        visible={false}
      />,
    );

    expect(container.querySelector('[data-slot="form-footer"]')).toBeNull();

    rerender(
      <FormFooter
        cancelHref="/estoque"
        className="static"
        pending={false}
        submitLabel="Salvar"
      />,
    );

    const footer = container.querySelector('[data-slot="form-footer"]');
    expect(footer?.className).toContain('static');
    expect(footer?.className).not.toContain('sticky');
  });

  it('keeps a pinned footer in the form layout', () => {
    const { container } = render(
      <FormFooter
        cancelHref="/contatos"
        pending={false}
        pinned
        submitLabel="Criar contato"
      />,
    );

    const footer = container.querySelector('[data-slot="form-footer"]');
    expect(footer?.className).toContain('shrink-0');
    expect(footer?.className).not.toContain('sticky');
  });

  it('marks the body while mounted and removes the marker on unmount', () => {
    const { unmount } = render(
      <FormFooter cancelHref="/estoque" pending={false} submitLabel="Salvar" />,
    );

    expect(document.body.dataset.formFooter).toBe('true');

    unmount();

    expect(document.body.dataset.formFooter).toBeUndefined();
  });
});
