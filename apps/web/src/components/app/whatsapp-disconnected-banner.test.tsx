// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsappDisconnectedBanner } from './whatsapp-disconnected-banner';

const { pathname } = vi.hoisted(() => ({
  pathname: { value: '/conversas' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => pathname.value,
}));

function statusResponse(status: string) {
  return {
    ok: true,
    json: vi.fn().mockResolvedValue({ status }),
  };
}

beforeEach(() => {
  pathname.value = '/conversas';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('WhatsappDisconnectedBanner', () => {
  it('renders the server-provided disconnected banner before polling', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );

    render(
      <WhatsappDisconnectedBanner
        canManageWhatsapp
        initialStatus="disconnected"
      />,
    );

    expect(screen.getByRole('status').getAttribute('data-slot')).toBe(
      'whatsapp-banner',
    );
  });

  it('renders no slot when WhatsApp is connected', async () => {
    const response = statusResponse('connected');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

    const { container } = render(
      <WhatsappDisconnectedBanner
        canManageWhatsapp
        initialStatus="connected"
      />,
    );

    await waitFor(() => expect(response.json).toHaveBeenCalled());
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelector('[data-slot]')).toBeNull();
  });

  it('reserves an empty, hidden slot on WhatsApp settings', () => {
    pathname.value = '/ajustes/whatsapp';
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );

    const { container } = render(
      <WhatsappDisconnectedBanner
        canManageWhatsapp
        initialStatus="disconnected"
      />,
    );

    const slot = container.querySelector(
      '[data-slot="whatsapp-banner-spacer"]',
    );
    expect(slot?.getAttribute('aria-hidden')).toBe('true');
    expect(slot?.textContent).toBe('');
    expect(slot?.className).toContain('h-10');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the admin reconnect button and seller notice when disconnected', async () => {
    const adminResponse = statusResponse('disconnected');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(adminResponse));

    const adminView = render(
      <WhatsappDisconnectedBanner
        canManageWhatsapp
        initialStatus="disconnected"
      />,
    );

    const adminBanner = await screen.findByRole('status');
    expect(adminBanner.className).toContain('h-10');
    expect(adminBanner.getAttribute('data-slot')).toBe('whatsapp-banner');
    expect(
      screen.getByRole('link', { name: 'Reconectar' }).getAttribute('href'),
    ).toBe('/ajustes/whatsapp');

    adminView.unmount();
    const sellerResponse = statusResponse('disconnected');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sellerResponse));
    render(
      <WhatsappDisconnectedBanner
        canManageWhatsapp={false}
        initialStatus="disconnected"
      />,
    );

    await waitFor(() => expect(sellerResponse.json).toHaveBeenCalled());
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('Avise um administrador')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Reconectar' })).toBeNull();
  });
});
