// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContentLayout } from './app-content-layout';

const { pathname } = vi.hoisted(() => ({
  pathname: { value: '/contatos' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
}));

vi.mock('@/components/app/whatsapp-disconnected-banner', () => ({
  WhatsappDisconnectedBanner: () => (
    <div data-testid="whatsapp-disconnected-banner" />
  ),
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
      <AppContentLayout canManageWhatsapp={false}>
        <div>Contact page</div>
      </AppContentLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain('flex-1');
    expect(shell.className).not.toContain('px-8');
    expect(screen.queryByTestId('whatsapp-disconnected-banner')).toBeNull();
  });

  it('uses the full content layout for a contact record', () => {
    pathname.value = '/contatos/11111111-1111-4111-8111-111111111111';
    const { container } = render(
      <AppContentLayout canManageWhatsapp={false}>
        <div>Contact record</div>
      </AppContentLayout>,
    );

    const shell = container.firstElementChild as HTMLElement;
    expect(shell.className).toContain('px-8');
    expect(screen.getByTestId('whatsapp-disconnected-banner')).not.toBeNull();
  });
});

describe('AppContentLayout IA routes', () => {
  it.each(['/ia', '/ia/regras'])(
    'keeps the sub-navigation layout for %s',
    (route) => {
      pathname.value = route;
      const { container } = render(
        <AppContentLayout canManageWhatsapp={false}>
          <div>IA page</div>
        </AppContentLayout>,
      );

      const shell = container.firstElementChild as HTMLElement;
      expect(shell.className).toContain('flex-1');
      expect(shell.className).not.toContain('px-8');
      expect(screen.queryByTestId('whatsapp-disconnected-banner')).toBeNull();
    },
  );
});
