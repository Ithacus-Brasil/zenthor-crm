// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { BrandSymbol } from './brand-symbol';

afterEach(cleanup);

describe('BrandSymbol', () => {
  it.each([
    {
      variant: 'negative' as const,
      primaryFill: 'currentColor',
      secondaryFill: 'currentColor',
      width: 40,
      height: 38,
    },
    {
      variant: 'color' as const,
      primaryFill: 'var(--color-marinho)',
      secondaryFill: 'var(--color-verde)',
      width: 56,
      height: 53,
    },
  ])(
    'renders the $variant mark with its accessible name and colors',
    ({ variant, primaryFill, secondaryFill, width, height }) => {
      render(<BrandSymbol height={height} variant={variant} width={width} />);

      const symbol = screen.getByRole('img', { name: 'Zenthor EV' });
      const paths = symbol.querySelectorAll('path');

      expect(symbol.getAttribute('viewBox')).toBe('0 0 220 208');
      expect(symbol.getAttribute('width')).toBe(String(width));
      expect(symbol.getAttribute('height')).toBe(String(height));
      expect(paths[0]?.getAttribute('fill')).toBe(primaryFill);
      expect(paths[1]?.getAttribute('fill')).toBe(secondaryFill);
      if (variant === 'negative') {
        expect(symbol.classList.contains('text-branco')).toBe(true);
      } else {
        expect(symbol.classList.contains('text-branco')).toBe(false);
      }
    },
  );
});
