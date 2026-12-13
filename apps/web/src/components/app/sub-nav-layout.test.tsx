// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bot } from 'lucide-react';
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
});
