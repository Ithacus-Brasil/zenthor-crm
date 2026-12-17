// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ContactCreatePageForm } from './contact-create-page-form';
import { ContactForm } from './contact-form';

const mocks = vi.hoisted(() => ({
  onSubmit: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));

vi.mock('@/components/forms/use-form-action', () => ({
  useFormAction: () => [null, mocks.onSubmit, false],
}));

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const contactFormProps = {
  action: async () => ({}),
  products: [],
  profiles: [],
  sourceDetails: [],
  stages: [],
};

describe('contact create form', () => {
  it('labels the opt-out checkbox and describes its helper', () => {
    render(
      <ContactForm
        {...contactFormProps}
        showActions
        submitLabel="Criar contato"
      />,
    );

    const name = screen.getByRole('textbox', { name: 'Nome' });
    const phone = screen.getByRole('textbox', { name: 'Telefone' });
    const checkbox = screen.getByRole('checkbox', {
      name: 'Não receber mensagens automáticas (opt-out)',
    });
    const helper = screen.getByText(
      'Mensagens automáticas e envios assistidos em lista não serão enviados para este contato.',
    );

    expect(name.hasAttribute('required')).toBe(false);
    expect(phone.hasAttribute('required')).toBe(false);
    expect(document.querySelector('label[for="name"]')?.textContent).toContain(
      '*',
    );
    expect(document.querySelector('label[for="phone"]')?.textContent).toContain(
      '*',
    );
    expect(checkbox.getAttribute('aria-describedby')).toBe(helper.id);
    fireEvent.click(
      screen.getByText('Não receber mensagens automáticas (opt-out)'),
    );
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: 'Criar contato' })).toBeTruthy();
  });

  it('makes a tag checkbox label toggle the checkbox', () => {
    render(
      <ContactForm
        {...contactFormProps}
        showTags
        tags={[{ color: '#123456', id: 'tag-1', name: 'VIP' }]}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'VIP' });
    fireEvent.click(screen.getByText('VIP'));

    expect(checkbox.getAttribute('aria-checked')).toBe('true');
  });

  it('scrolls the form separately from its pinned footer', () => {
    const { container } = render(
      <ContactCreatePageForm
        {...contactFormProps}
        canReassign={false}
        initial={{}}
        loadError={false}
        tags={[]}
      />,
    );

    const formScroller = container.querySelector('[data-layout-scroll]');
    const footer = container.querySelector('[data-slot="form-footer"]');

    expect(screen.getByRole('button', { name: 'Criar contato' })).toBeTruthy();
    expect(formScroller?.className).toContain('overflow-y-auto');
    expect(footer?.className).toContain('shrink-0');
    expect(footer?.className).not.toContain('sticky');
  });
});
