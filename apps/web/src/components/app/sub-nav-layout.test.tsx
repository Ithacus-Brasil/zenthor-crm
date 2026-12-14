// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bot, List } from 'lucide-react';
import { SubNavLayout } from './sub-nav-layout';

vi.mock('next/navigation', () => ({
  usePathname: () => '/ia/regras',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
});

describe('SubNavLayout', () => {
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
    expect(link.classList.contains('items-start')).toBe(true);
    const label = screen.getByText('Perdidos por preço');
    expect(label.classList.contains('line-clamp-2')).toBe(true);
    expect(label.classList.contains('break-words')).toBe(true);
    expect(screen.getByText('4').classList.contains('self-start')).toBe(true);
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
