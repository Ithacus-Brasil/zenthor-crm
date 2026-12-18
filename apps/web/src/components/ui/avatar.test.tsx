// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar } from './avatar';

afterEach(cleanup);

describe('Avatar', () => {
  it('renders the sidebar tone at the reviewed size and weight', () => {
    render(<Avatar name="Ulisses Ferreira" size={36} tone="sidebar" />);

    const avatar = screen.getByRole('img', { name: 'Ulisses Ferreira' });
    expect(avatar.textContent).toBe('UF');
    expect(avatar.className).toContain('size-9');
    expect(avatar.className).toContain('bg-branco/16');
    expect(avatar.className).toContain('text-branco');
    expect(avatar.className).toContain('sidebar-avatar');
  });
});
