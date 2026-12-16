import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandSymbol } from './brand-symbol';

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
  ])('renders the $variant mark with its accessible name and colors', ({
    variant,
    primaryFill,
    secondaryFill,
    width,
    height,
  }) => {
    render(<BrandSymbol height={height} variant={variant} width={width} />);

    const symbol = screen.getByRole('img', { name: 'Zenthor EV' });
    const paths = symbol.querySelectorAll('path');

    expect(symbol).toHaveAttribute('viewBox', '0 0 220 208');
    expect(symbol).toHaveAttribute('width', String(width));
    expect(symbol).toHaveAttribute('height', String(height));
    expect(paths[0]).toHaveAttribute('fill', primaryFill);
    expect(paths[1]).toHaveAttribute('fill', secondaryFill);
    expect(symbol).toHaveClass(variant === 'negative' ? 'text-branco' : '');
  });
});
