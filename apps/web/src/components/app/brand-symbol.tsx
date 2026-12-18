type BrandSymbolProps = {
  height: number;
  variant: 'negative' | 'color';
  width: number;
};

export function BrandSymbol({ height, variant, width }: BrandSymbolProps) {
  const isNegative = variant === 'negative';

  return (
    <svg
      aria-label="Zenthor EV"
      className={isNegative ? 'text-branco' : undefined}
      height={height}
      role="img"
      viewBox="0 0 220 208"
      width={width}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M55.1916 0H218.467L87.3868 132.23H119.582L97.7352 164.808H0L124.564 43.6934H5.36585L55.1916 0Z"
        fill={isNegative ? 'currentColor' : 'var(--color-marinho)'}
        fillRule="evenodd"
        clipRule="evenodd"
      />
      <path
        d="M178.606 52.8921L158.293 87.0036H220L78.188 207.735L134.146 125.331H105.401L178.606 52.8921Z"
        fill={isNegative ? 'currentColor' : 'var(--color-verde)'}
        fillRule="evenodd"
        clipRule="evenodd"
      />
    </svg>
  );
}
