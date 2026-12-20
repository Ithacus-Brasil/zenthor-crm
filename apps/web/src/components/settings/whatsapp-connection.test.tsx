// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor, within } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsappConnection } from './whatsapp-connection';

const mocks = vi.hoisted(() => ({
  connectChannelAction: vi.fn(),
  createClient: vi.fn(),
  getSession: vi.fn(),
  logoutChannelAction: vi.fn(),
  qrToDataUrl: vi.fn(),
  refresh: vi.fn(),
  switchChannelNumberAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('qrcode', () => ({
  default: { toDataURL: mocks.qrToDataUrl },
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: mocks.createClient,
}));

vi.mock('@/app/(app)/ajustes/whatsapp/actions', () => ({
  connectChannelAction: mocks.connectChannelAction,
  logoutChannelAction: mocks.logoutChannelAction,
  switchChannelNumberAction: mocks.switchChannelNumberAction,
}));

const baseProps = {
  accountType: null as 'business' | 'personal' | null,
  canManage: true,
  channelId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  channelLabel: 'WhatsApp principal',
  lastError: null,
  phone: '+5511999999999' as string | null,
  preview: false,
  qrCode: null as string | null,
  qrExpiresAt: null as string | null,
  status: 'disconnected',
};

function connectionFixture(overrides: Partial<typeof baseProps> = {}) {
  return <WhatsappConnection {...baseProps} {...overrides} />;
}

function renderConnection(overrides: Partial<typeof baseProps> = {}) {
  return render(connectionFixture(overrides));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mocks.getSession.mockResolvedValue({
    data: { session: null },
    error: null,
  });
  mocks.createClient.mockReturnValue({
    auth: { getSession: mocks.getSession },
    realtime: { setAuth: vi.fn() },
    channel: vi.fn(),
    removeChannel: vi.fn(),
  });
  mocks.connectChannelAction.mockResolvedValue(undefined);
  mocks.logoutChannelAction.mockResolvedValue(undefined);
  mocks.qrToDataUrl.mockResolvedValue('data:image/png;base64,qr');
  mocks.switchChannelNumberAction.mockResolvedValue(undefined);
});

describe('WhatsappConnection', () => {
  it('requests a QR once per mount and honors the 60-second storage guard', async () => {
    const view = renderConnection();

    await waitFor(() => {
      expect(mocks.connectChannelAction).toHaveBeenCalledTimes(1);
    });
    view.rerender(connectionFixture());
    expect(mocks.connectChannelAction).toHaveBeenCalledTimes(1);

    cleanup();
    vi.clearAllMocks();
    sessionStorage.setItem(
      `zenthor:wa-qr-request:${baseProps.channelId}`,
      String(Date.now() - 30_000),
    );
    mocks.createClient.mockReturnValue({
      auth: { getSession: mocks.getSession },
      realtime: { setAuth: vi.fn() },
      channel: vi.fn(),
      removeChannel: vi.fn(),
    });

    renderConnection();

    expect(mocks.connectChannelAction).not.toHaveBeenCalled();
    expect(screen.getByText('Gerando QR code…')).toBeTruthy();
  });

  it('shows the account type next to the connected number', () => {
    renderConnection({ accountType: 'business', status: 'connected' });

    expect(
      screen.getByText(
        'WhatsApp principal · (11) 99999-9999 · WhatsApp Business',
      ),
    ).toBeTruthy();

    cleanup();
    renderConnection({ accountType: null, status: 'connected' });

    expect(
      screen.getByText('WhatsApp principal · (11) 99999-9999 · WhatsApp'),
    ).toBeTruthy();
  });

  it('does not request a QR when connected', () => {
    renderConnection({ status: 'connected' });

    expect(mocks.connectChannelAction).not.toHaveBeenCalled();
  });

  it('offers a manual QR request after a connected channel becomes disconnected', async () => {
    const user = userEvent.setup();
    const view = renderConnection({ status: 'connected' });

    view.rerender(connectionFixture({ status: 'disconnected' }));

    expect(screen.queryByText('Gerando QR code…')).toBeNull();
    expect(mocks.connectChannelAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Gerar QR code' }));

    await waitFor(() => {
      expect(mocks.connectChannelAction).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('Gerando QR code…')).toBeTruthy();
  });

  it('honors the recent-request guard for manual QR generation', async () => {
    const user = userEvent.setup();
    sessionStorage.setItem(
      `zenthor:wa-qr-request:${baseProps.channelId}`,
      String(Date.now() - 30_000),
    );
    const view = renderConnection({ status: 'connected' });

    view.rerender(connectionFixture({ status: 'disconnected' }));
    await user.click(screen.getByRole('button', { name: 'Gerar QR code' }));

    expect(mocks.connectChannelAction).not.toHaveBeenCalled();
    expect(screen.getByText('Gerando QR code…')).toBeTruthy();
  });

  it('does not request a QR without WhatsApp management permission', () => {
    renderConnection({ canManage: false });

    expect(mocks.connectChannelAction).not.toHaveBeenCalled();
  });

  it('requests a QR on mount when a pending QR has already expired', async () => {
    renderConnection({
      status: 'qr_pending',
      qrCode: 'expired-qr',
      qrExpiresAt: '2020-01-01T00:00:00.000Z',
    });

    await waitFor(() => {
      expect(mocks.connectChannelAction).toHaveBeenCalledTimes(1);
    });
  });

  it('does not show Conectar or Desconectar while disconnected', () => {
    renderConnection();

    expect(screen.queryByRole('button', { name: 'Conectar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desconectar' })).toBeNull();
  });

  it('confirms before switching numbers and then requests a fresh connection', async () => {
    const user = userEvent.setup();
    renderConnection({ status: 'connected' });

    await user.click(screen.getByRole('button', { name: 'Trocar número' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(
      'O número atual será desconectado do CRM e um novo QR code será gerado para conectar outro número.',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    ).toBeTruthy();

    await user.click(
      within(dialog).getByRole('button', { name: 'Trocar número' }),
    );

    await waitFor(() => {
      expect(mocks.switchChannelNumberAction).toHaveBeenCalledWith(
        baseProps.channelId,
        expect.any(FormData),
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('uses a destructive modal to confirm disconnecting', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm');
    renderConnection({ status: 'connected' });

    await user.click(screen.getByRole('button', { name: 'Desconectar' }));
    const dialog = screen.getByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', {
      name: 'Desconectar',
    });

    expect(confirmButton.className).toContain('bg-alerta');
    expect(confirm).not.toHaveBeenCalled();
    await user.click(confirmButton);

    await waitFor(() => {
      expect(mocks.logoutChannelAction).toHaveBeenCalledWith(
        baseProps.channelId,
        expect.any(FormData),
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('shows and retries a new-code action when a displayed QR expires', async () => {
    const user = userEvent.setup();
    const view = renderConnection({
      status: 'qr_pending',
      phone: null,
      qrCode: 'fake-qr',
      qrExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await screen.findByAltText('QR code para conectar o WhatsApp');

    view.rerender(
      connectionFixture({
        status: 'qr_pending',
        phone: null,
        qrCode: 'fake-qr',
        qrExpiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );

    const newCodeButton = await screen.findByRole('button', {
      name: 'Gerar novo QR code',
    });
    expect(screen.getAllByText('QR code expirado').length).toBeGreaterThan(0);
    expect(mocks.connectChannelAction).not.toHaveBeenCalled();

    await user.click(newCodeButton);

    await waitFor(() => {
      expect(mocks.connectChannelAction).toHaveBeenCalledWith(
        baseProps.channelId,
        expect.any(FormData),
      );
    });
    expect(screen.getByText('Gerando QR code…')).toBeTruthy();
  });

  it('shows the no-response message and retry action after 45 seconds', async () => {
    vi.useFakeTimers();
    const view = renderConnection();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });

    expect(
      screen.getByText('O servidor de mensagens não respondeu.'),
    ).toBeTruthy();
    const retryButton = screen.getByRole('button', {
      name: 'Tentar novamente',
    });
    expect(mocks.connectChannelAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      retryButton.click();
      await Promise.resolve();
    });

    expect(mocks.connectChannelAction).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText('O servidor de mensagens não respondeu.'),
    ).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(44_999);
    });
    expect(
      screen.queryByText('O servidor de mensagens não respondeu.'),
    ).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(
      screen.getByText('O servidor de mensagens não respondeu.'),
    ).toBeTruthy();

    view.rerender(
      connectionFixture({
        status: 'qr_pending',
        qrCode: 'fresh-qr',
        qrExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      screen.getByAltText('QR code para conectar o WhatsApp'),
    ).toBeTruthy();
    expect(
      screen.queryByText('O servidor de mensagens não respondeu.'),
    ).toBeNull();
  });

  it('does not call actions, realtime, or sessionStorage in preview mode', async () => {
    vi.useFakeTimers();
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderConnection({
      preview: true,
      status: 'qr_pending',
      qrCode: 'gallery-qr',
      qrExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.resolve();
    });

    expect(mocks.connectChannelAction).not.toHaveBeenCalled();
    expect(mocks.logoutChannelAction).not.toHaveBeenCalled();
    expect(mocks.switchChannelNumberAction).not.toHaveBeenCalled();
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('does not schedule an expiry timer for a far-future preview QR', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    renderConnection({
      preview: true,
      status: 'qr_pending',
      qrCode: 'gallery-qr',
      qrExpiresAt: '2099-12-31T23:59:59.000Z',
    });

    await screen.findByAltText('QR code para conectar o WhatsApp');

    expect(
      setTimeoutSpy.mock.calls.some(
        ([, delay]) => typeof delay === 'number' && delay > 2_147_483_647,
      ),
    ).toBe(false);
  });
});
