// @vitest-environment jsdom

import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@/test-utils';
import type { DemoDataCounts } from '@/lib/demo-data';
import { ptBR } from '@/lib/i18n/pt-BR';
import { DemoDataCard } from './demo-data-card';

const mocks = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  removeDemoDataAction: vi.fn(),
  notify: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
}));
vi.mock('@/app/(app)/ajustes/sistema/demo-actions', () => ({
  removeDemoDataAction: mocks.removeDemoDataAction,
}));
vi.mock('@/lib/notify', () => ({
  notify: mocks.notify,
}));

const emptyCounts: DemoDataCounts = {
  total: 0,
  contacts: 0,
  conversations: 0,
  messages: 0,
  activities: 0,
  sales: 0,
  visits: 0,
  tasks: 0,
  scheduled_messages: 0,
  cadence_runs: 0,
  notifications: 0,
  ai_usage_events: 0,
  ai_turns: 0,
};

const populatedCounts: DemoDataCounts = {
  ...emptyCounts,
  total: 7,
  contacts: 3,
  conversations: 2,
  messages: 2,
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('DemoDataCard', () => {
  it('shows the empty state without a removal action when no demo records exist', () => {
    render(<DemoDataCard counts={emptyCounts} loadError={false} />);

    expect(screen.getByText(ptBR.settings.system.demoData.empty)).toBeTruthy();
    expect(
      screen.queryByRole('button', {
        name: ptBR.settings.system.demoData.remove,
      }),
    ).toBeNull();
  });

  it('requires REMOVER and reports successful deletion', async () => {
    const user = userEvent.setup();
    mocks.removeDemoDataAction.mockResolvedValue({ counts: populatedCounts });
    render(<DemoDataCard counts={populatedCounts} loadError={false} />);

    expect(screen.getByText('3')).toBeTruthy();
    await user.click(
      screen.getByRole('button', {
        name: ptBR.settings.system.demoData.remove,
      }),
    );

    const confirmButton = screen.getByRole('button', {
      name: ptBR.settings.system.demoData.confirm,
    });
    expect(confirmButton.hasAttribute('disabled')).toBe(true);

    await user.type(
      screen.getByRole('textbox', {
        name: ptBR.settings.system.demoData.confirmLabel,
      }),
      'REMOVER',
    );
    expect(confirmButton.hasAttribute('disabled')).toBe(false);
    await user.click(confirmButton);

    await waitFor(() => {
      expect(mocks.removeDemoDataAction).toHaveBeenCalledWith('REMOVER');
      expect(mocks.notify.success).toHaveBeenCalledWith(
        ptBR.settings.system.demoData.removed(7),
      );
      expect(mocks.router.refresh).toHaveBeenCalledOnce();
    });
  });

  it('shows an error toast when removal fails', async () => {
    const user = userEvent.setup();
    mocks.removeDemoDataAction.mockResolvedValue({
      error: ptBR.settings.system.demoData.removeError,
    });
    render(<DemoDataCard counts={populatedCounts} loadError={false} />);

    await user.click(
      screen.getByRole('button', {
        name: ptBR.settings.system.demoData.remove,
      }),
    );
    await user.type(
      screen.getByRole('textbox', {
        name: ptBR.settings.system.demoData.confirmLabel,
      }),
      'REMOVER',
    );
    await user.click(
      screen.getByRole('button', {
        name: ptBR.settings.system.demoData.confirm,
      }),
    );

    await waitFor(() => {
      expect(mocks.notify.error).toHaveBeenCalledWith(
        ptBR.settings.system.demoData.removeError,
      );
    });
  });
});
