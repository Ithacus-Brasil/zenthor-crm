// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContentLayout } from './app-content-layout';

const { pathname } = vi.hoisted(() => ({
  pathname: { value: '/contatos' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
}));

beforeEach(() => {
  pathname.value = '/contatos';
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AppContentLayout contact routes', () => {
  it.each([
    '/contatos',
    '/contatos/listas',
    '/contatos/listas/11111111-1111-4111-8111-111111111111',
    '/contatos/novo',
  ])('keeps the sub-navigation layout for %s', (route) => {
    pathname.value = route;
    const { container } = render(
      <AppContentLayout>
        <div>Contact page</div>
      </AppContentLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain('flex-1');
    expect(shell.className).toContain('overflow-hidden');
    expect(shell.className).not.toContain('px-8');
  });

  it('uses the full content layout for a contact record', () => {
    pathname.value = '/contatos/11111111-1111-4111-8111-111111111111';
    const { container } = render(
      <AppContentLayout>
        <div>Contact record</div>
      </AppContentLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain('px-8');
    expect(shell.className).toContain('pt-6');
    expect(shell.className).toContain('pb-10');
    expect(shell.hasAttribute('data-layout-origin')).toBe(true);
    expect(shell.hasAttribute('data-layout-scroll')).toBe(true);
  });
});

describe('AppContentLayout standard routes', () => {
  it.each(['/agenda', '/tarefas', '/pipeline', '/painel', '/estoque'])(
    'uses the shell scroll container and padding for %s',
    (route) => {
      pathname.value = route;
      const { container } = render(
        <AppContentLayout>
          <div>Page</div>
        </AppContentLayout>,
      );

      const shell = container.firstElementChild as HTMLElement;
      expect(shell.className).toContain('overflow-y-auto');
      expect(shell.className).toContain('px-8');
      expect(shell.className).toContain('pt-6');
      expect(shell.className).toContain('pb-10');
      expect(shell.hasAttribute('data-layout-origin')).toBe(true);
      expect(shell.hasAttribute('data-layout-scroll')).toBe(true);
    },
  );
});

describe('AppContentLayout IA routes', () => {
  it.each(['/ia', '/ia/passagem'])(
    'keeps the sub-navigation layout for %s',
    (route) => {
      pathname.value = route;
      const { container } = render(
        <AppContentLayout>
          <div>IA page</div>
        </AppContentLayout>,
      );

      const shell = container.firstElementChild as HTMLElement;
      expect(shell.className).toContain('flex-1');
      expect(shell.className).toContain('overflow-hidden');
      expect(shell.className).not.toContain('px-8');
    },
  );
});

describe('AppContentLayout conversations', () => {
  it('fills the content area without scrolling or page padding', () => {
    pathname.value = '/conversas';
    const { container } = render(
      <AppContentLayout>
        <div>Conversations</div>
      </AppContentLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain('overflow-hidden');
    expect(shell.className).toContain('min-h-0');
    expect(shell.className).not.toContain('px-8');
    expect(shell.hasAttribute('data-layout-scroll')).toBe(true);
  });
});
