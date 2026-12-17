// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';

afterEach(cleanup);

describe('StatusBadge', () => {
  it('shows an active status with a green dot', () => {
    render(<StatusBadge active />);

    const status = screen.getByText('Ativo');
    expect(status).toBeTruthy();
    expect(status.querySelector('span')?.classList.contains('bg-verde')).toBe(
      true,
    );
  });

  it('shows an inactive status with a muted dot', () => {
    render(<StatusBadge active={false} />);

    const status = screen.getByText('Inativo');
    expect(status).toBeTruthy();
    expect(status.querySelector('span')?.classList.contains('bg-texto2')).toBe(
      true,
    );
  });
});
