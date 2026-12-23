// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bot, List, User } from 'lucide-react';
import { SubNavLayout } from './sub-nav-layout';

const { pathname, searchParams } = vi.hoisted(() => ({
  pathname: { value: '/ia/passagem' },
  searchParams: { value: '' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
  useSearchParams: () => new URLSearchParams(searchParams.value),
}));

beforeEach(() => {
  pathname.value = '/ia/passagem';
  searchParams.value = '';
});

afterEach(() => {
  cleanup();
});

describe('SubNavLayout', () => {
  it('uses the shared page padding in its content area', () => {
    const { container } = render(
      <SubNavLayout
        groups={[]}
        navigationLabel="Navegação"
        title="Configurações"
      >
        <div />
      </SubNavLayout>,
    );

    const content = container.querySelector('div.bg-fundo');

    expect(content?.className).toContain('px-8');
    expect(content?.className).toContain('pt-6');
    expect(content?.className).toContain('pb-10');
    expect(content?.hasAttribute('data-layout-origin')).toBe(true);
    expect(content?.hasAttribute('data-layout-scroll')).toBe(true);
  });

  it('keeps sub-navigation scrollable and content padded on narrow screens', () => {
    const { container } = render(
      <SubNavLayout
        groups={[
          {
            label: 'Geral',
            items: [{ href: '/ajustes/loja', label: 'Loja e horários' }],
          },
        ]}
        navigationLabel="Navegação"
        title="Ajustes"
      >
        <div />
      </SubNavLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    const aside = container.querySelector('aside');
    const navigation = aside?.querySelector('nav');
    const link = screen.getByRole('link', { name: 'Loja e horários' });
    const content = container.querySelector('[data-slot="subnav-content"]');

    expect(shell.className).toContain('flex-col');
    expect(shell.className).toContain('lg:flex-row');
    expect(aside?.className).toContain('overflow-x-auto');
    expect(navigation?.className).toContain('w-max');
    expect(link.className).toContain('whitespace-nowrap');
    expect(content?.className).toContain('px-4');
    expect(content?.className).toContain('sm:px-8');
  });

  it('keeps the contact creation form inside its own scroll area', () => {
    pathname.value = '/contatos/novo';

    const { container } = render(
      <SubNavLayout
        groups={[]}
        navigationLabel="Navegação de contatos"
        title="Contatos"
        width="wide"
      >
        <div data-layout-scroll>Form</div>
      </SubNavLayout>,
    );

    const content = container.querySelector(
      '[data-slot="subnav-content"]',
    ) as HTMLElement;

    expect(content.className).toContain('overflow-hidden');
    expect(content.className).not.toContain('overflow-y-auto');
    expect(content.hasAttribute('data-layout-origin')).toBe(true);
    expect(content.hasAttribute('data-layout-scroll')).toBe(true);
  });

  it('keeps Ajustes, IA, and Contatos sub-navigation widths distinct', () => {
    const { container, rerender } = render(
      <SubNavLayout groups={[]} navigationLabel="Navegação" title="Ajustes">
        <div />
      </SubNavLayout>,
    );

    const aside = container.querySelector('aside');
    expect(aside?.className).toContain('subnav-default');

    rerender(
      <SubNavLayout
        groups={[]}
        icon={Bot}
        navigationLabel="Navegação da IA"
        title="IA"
        width="ai"
      >
        <div />
      </SubNavLayout>,
    );

    expect(aside?.className).toContain('subnav-ai');
    expect(aside?.className).not.toContain('subnav-default');

    rerender(
      <SubNavLayout
        groups={[]}
        navigationLabel="Navegação"
        title="Contatos"
        width="wide"
      >
        <div />
      </SubNavLayout>,
    );

    expect(aside?.className).toContain('subnav-wide');
    expect(aside?.className).not.toContain('subnav-default');
    expect(aside?.className).not.toContain('subnav-ai');
  });

  it('uses tokenized Ajustes navigation typography and active styling', () => {
    pathname.value = '/ajustes/whatsapp';

    render(
      <SubNavLayout
        groups={[
          {
            label: 'CANAIS',
            items: [
              { href: '/ajustes/whatsapp', label: 'WhatsApp' },
              { href: '/ajustes/loja', label: 'Loja e horários' },
            ],
          },
        ]}
        navigationLabel="Navegação de ajustes"
        title="Ajustes"
      >
        <div />
      </SubNavLayout>,
    );

    const activeItem = screen.getByRole('link', { name: 'WhatsApp' });
    const inactiveItem = screen.getByRole('link', {
      name: 'Loja e horários',
    });
    const groupLabel = screen.getByText('CANAIS');

    expect(activeItem.getAttribute('aria-current')).toBe('page');
    expect(activeItem.className).toContain('px-2.5');
    expect(activeItem.className).toContain('py-2');
    expect(activeItem.className).toContain('rounded-control');
    expect(activeItem.className).toContain('text-label');
    expect(activeItem.className).toContain('font-semibold');
    expect(activeItem.className).toContain('bg-faixa');
    expect(inactiveItem.className).toContain('hover:bg-linha-hover');
    expect(inactiveItem.className).toContain('font-medium');
    expect(groupLabel.className).toContain('text-meta');
    expect(groupLabel.className).toContain('font-semibold');
    expect(groupLabel.className).toContain('uppercase');
    expect(groupLabel.className).toContain('text-texto2');
  });

  it('renders an optional icon before the title', () => {
    render(
      <SubNavLayout
        groups={[]}
        icon={Bot}
        navigationLabel="Navegação da IA"
        title="IA Z-Thor"
      >
        <div />
      </SubNavLayout>,
    );

    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'IA Z-Thor',
    });
    expect(heading.querySelector('svg')).not.toBeNull();
  });

  it('renders an optional icon beside a sub-navigation item label', () => {
    render(
      <SubNavLayout
        groups={[
          {
            label: 'LISTAS SALVAS',
            items: [
              {
                href: '/contatos/listas/list-1',
                label: 'Perdidos por preço',
                wrap: true,
                icon: <List aria-hidden="true" className="h-4 w-4 shrink-0" />,
                count: 4,
              },
            ],
          },
        ]}
        navigationLabel="Navegação de contatos"
        title="Contatos"
      >
        <div />
      </SubNavLayout>,
    );

    const link = screen.getByRole('link', { name: 'Perdidos por preço 4' });
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link.classList.contains('lg:items-start')).toBe(true);
    const label = screen.getByText('Perdidos por preço');
    expect(label.classList.contains('lg:line-clamp-2')).toBe(true);
    expect(label.classList.contains('lg:break-words')).toBe(true);
    expect(screen.getByText('4').classList.contains('lg:self-start')).toBe(
      true,
    );
  });

  it('keeps exact contact navigation inactive on a saved-list route', () => {
    pathname.value = '/contatos/listas/list-1';
    searchParams.value = 'responsavel=eu';

    render(
      <SubNavLayout
        groups={[
          {
            label: '',
            items: [
              {
                href: '/contatos',
                label: 'Todos os contatos',
                exact: true,
                icon: <User aria-hidden="true" className="h-4 w-4 shrink-0" />,
              },
              {
                href: '/contatos?responsavel=eu',
                label: 'Meus contatos',
                exact: true,
                activeQuery: { responsavel: 'eu' },
                icon: <User aria-hidden="true" className="h-4 w-4 shrink-0" />,
              },
              {
                href: '/contatos/listas/list-1',
                label: 'Lista salva',
                wrap: true,
                icon: <List aria-hidden="true" className="h-4 w-4 shrink-0" />,
              },
            ],
          },
        ]}
        navigationLabel="Navegação de contatos"
        title="Contatos"
      >
        <div />
      </SubNavLayout>,
    );

    const allContacts = screen.getByRole('link', {
      name: 'Todos os contatos',
    });
    const myContacts = screen.getByRole('link', { name: 'Meus contatos' });
    const savedList = screen.getByRole('link', { name: 'Lista salva' });

    expect(allContacts.getAttribute('aria-current')).toBeNull();
    expect(myContacts.getAttribute('aria-current')).toBeNull();
    expect(savedList.getAttribute('aria-current')).toBe('page');
    expect(allContacts.querySelector('svg')).not.toBeNull();
    expect(myContacts.querySelector('svg')).not.toBeNull();
    expect(
      screen.getByText('Todos os contatos').classList.contains('truncate'),
    ).toBe(true);
    expect(
      screen.getByText('Todos os contatos').classList.contains('line-clamp-2'),
    ).toBe(false);
  });

  it('renders a group action after its items and description', () => {
    render(
      <SubNavLayout
        groups={[
          {
            label: 'LISTAS SALVAS',
            items: [],
            description: 'Nenhuma lista salva.',
            action: <button type="button">+ Nova lista</button>,
          },
        ]}
        navigationLabel="Navegação de contatos"
        title="Contatos"
      >
        <div />
      </SubNavLayout>,
    );

    expect(screen.getByText('Nenhuma lista salva.')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Nova lista' })).toBeTruthy();
  });
});
