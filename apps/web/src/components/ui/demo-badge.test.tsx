// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { DemoBadge } from './demo-badge';

afterEach(() => cleanup());

describe('DemoBadge', () => {
  it('renders the accessible demo tag using the shared Tag styles', () => {
    render(<DemoBadge />);

    const badge = screen.getByLabelText(ptBR.demoBadge.ariaLabel);

    expect(badge.textContent).toBe(ptBR.demoBadge.label);
    expect(badge.className).toContain('border-fio');
    expect(badge.className).toContain('bg-branco');
    expect(badge.className).toContain('text-meta');
    expect(badge.className).toContain('text-marinho');
  });
});
