// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { MessageCircle, Users } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { SidebarItem } from './sidebar-item';

afterEach(cleanup);

describe('SidebarItem', () => {
  it('uses its visible label as its accessible name and marks only active items', () => {
    const { container } = render(
      <div>
        <SidebarItem href="/conversas" icon={MessageCircle} label="Conversas" />
        <SidebarItem active href="/contatos" icon={Users} label="Contatos" />
      </div>,
    );

    const inactive = screen.getByRole('link', { name: 'Conversas' });
    const active = screen.getByRole('link', { name: 'Contatos' });

    expect(inactive.getAttribute('aria-current')).toBeNull();
    expect(active.getAttribute('aria-current')).toBe('page');
    expect(inactive.textContent).toContain('Conversas');
    expect(inactive.querySelector('.sidebar-active-indicator')).toBeNull();
    expect(active.querySelector('.sidebar-active-indicator')).not.toBeNull();
    expect(
      container.querySelectorAll('.sidebar-active-indicator'),
    ).toHaveLength(1);
  });

  it('shows the full label in a tooltip on hover', async () => {
    const user = userEvent.setup();
    render(<SidebarItem href="/contatos" icon={Users} label="Contatos" />);

    await user.hover(screen.getByRole('link', { name: 'Contatos' }));

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toBe('Contatos');
    expect(tooltip.getAttribute('data-side')).toBe('right');
  });
});
