// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test-utils';
import { ptBR } from '@/lib/i18n/pt-BR';
import UiGalleryPage from './page';

const mocks = vi.hoisted(() => ({
  canAccessSettingsTab: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  requireAccess: vi.fn(),
  router: { push: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  usePathname: () => '/dev/ui',
  useRouter: () => mocks.router,
}));

vi.mock('@/lib/auth/require-access', () => ({
  requireAccess: mocks.requireAccess,
}));

vi.mock('@/lib/settings/navigation', () => ({
  canAccessSettingsTab: mocks.canAccessSettingsTab,
}));

describe('/dev/ui', () => {
  beforeEach(() => {
    vi.stubEnv('APP_ENV', 'test');
    vi.clearAllMocks();
    mocks.requireAccess.mockResolvedValue({ permissions: ['users.manage'] });
    mocks.canAccessSettingsTab.mockReturnValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 404 in production', async () => {
    vi.stubEnv('APP_ENV', 'production');

    await expect(UiGalleryPage()).rejects.toThrow('NEXT_NOT_FOUND');

    expect(mocks.requireAccess).not.toHaveBeenCalled();
  });

  it('returns 404 when the user cannot manage users', async () => {
    mocks.canAccessSettingsTab.mockReturnValue(false);

    await expect(UiGalleryPage()).rejects.toThrow('NEXT_NOT_FOUND');

    expect(mocks.requireAccess).toHaveBeenCalledWith('/ajustes');
    expect(mocks.canAccessSettingsTab).toHaveBeenCalledWith(
      '/ajustes/usuarios',
      ['users.manage'],
    );
  });

  it('renders every primitive and token section', async () => {
    render(await UiGalleryPage());

    await screen.findByAltText('QR code para conectar o WhatsApp');

    for (const heading of [
      'Button · §1.3',
      'Input · §1.4',
      'Select · §1.4',
      'Textarea · §1.4',
      'Checkbox · §1.4',
      'Toggle · §1.4',
      'Tag · §2.5',
      'Badge · §2.5',
      'Avatar · §1.2',
      'Table · §2.2',
      'Card · §1.6',
      'Modal · §1.3',
      'Toast · §1.8',
      'Empty state · §1.8',
      ptBR.devUi.compactEmptyState,
      'Sidebar item · §1.2',
      'Skeleton · §1.8',
      'Tooltip · §1.2',
      'Cores · §1.2',
      'Tipografia · §1.5',
      'Raios · §1.6',
      'Elevação · §1.6',
      ptBR.devUi.segmentedControl.linkState,
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByLabelText(ptBR.demoBadge.ariaLabel)).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: ptBR.pipeline.boardPhases.preSales })
        .getAttribute('aria-current'),
    ).toBe('page');
  });
});
