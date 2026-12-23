// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@/test-utils';
import SystemSettingsPage from './page';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireAccess: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@/lib/auth/require-access', () => ({
  requireAccess: mocks.requireAccess,
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mocks.createClient,
}));
vi.mock('@/components/settings/demo-data-card', () => ({
  DemoDataCard: () => <div data-testid="demo-data-card" />,
}));
vi.mock('@/components/settings/system-monitor-panel', () => ({
  SystemMonitorPanel: () => <div data-testid="system-monitor" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({
    data: null,
    error: new Error('not available'),
  });
  mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
});

afterEach(() => cleanup());

describe('SystemSettingsPage', () => {
  it('shows demo data controls to a custom profile with system.manage', async () => {
    mocks.requireAccess.mockResolvedValue({
      permissions: ['system.manage'],
      roleKey: 'custom_system',
    });

    render(await SystemSettingsPage());

    expect(screen.getByTestId('demo-data-card')).toBeTruthy();
    expect(mocks.rpc).toHaveBeenCalledWith('demo_data_counts');
  });

  it('hides demo data controls when system.manage is absent', async () => {
    mocks.requireAccess.mockResolvedValue({
      permissions: ['whatsapp.manage'],
      roleKey: 'admin',
    });

    render(await SystemSettingsPage());

    expect(screen.queryByTestId('demo-data-card')).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalledWith('demo_data_counts');
  });
});
