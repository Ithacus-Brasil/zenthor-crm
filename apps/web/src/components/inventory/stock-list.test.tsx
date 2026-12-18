// @vitest-environment jsdom

import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@/test-utils';
import { StockList } from './stock-list';

const mocks = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  searchParams: 'origem=instagram&inativos=1',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/estoque',
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(mocks.searchParams),
}));

describe('StockList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchParams = 'origem=instagram&inativos=1';
  });

  it('replaces the status query and preserves unrelated parameters', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <StockList hasResults status="todos" summary={<p>Resumo</p>}>
        <article>Modelo</article>
      </StockList>,
    );

    expect(
      container.querySelector('.grid-cards')?.getAttribute('aria-busy'),
    ).toBe('false');
    await user.click(screen.getByRole('radio', { name: 'Ativos' }));

    expect(mocks.router.replace).toHaveBeenCalledWith(
      '/estoque?origem=instagram&status=ativos',
      { scroll: false },
    );
  });
});
