// @vitest-environment jsdom

import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsappConnection } from './whatsapp-connection';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  refresh: vi.fn(),
  switchChannelNumberAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getSession: mocks.getSession },
  }),
}));

vi.mock('@/app/(app)/ajustes/whatsapp/actions', () => ({
  connectChannelAction: vi.fn(),
  logoutChannelAction: vi.fn(),
  switchChannelNumberAction: mocks.switchChannelNumberAction,
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({
    data: { session: null },
    error: null,
  });
  mocks.switchChannelNumberAction.mockResolvedValue(undefined);
});

describe('WhatsappConnection', () => {
  it('confirms before switching numbers and then requests a fresh connection', async () => {
    const user = userEvent.setup();
    const channelId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    render(
      <WhatsappConnection
        channelId={channelId}
        channelLabel="WhatsApp principal"
        lastError={null}
        phone="+5511999999999"
        qrCode={null}
        qrExpiresAt={null}
        status="connected"
      />,
    );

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
        channelId,
        expect.any(FormData),
      );
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
