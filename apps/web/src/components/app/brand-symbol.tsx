import Image from 'next/image';

type BrandSymbolProps = {
  size?: number;
};

export function BrandSymbol({ size = 40 }: BrandSymbolProps) {
  return (
    <Image
      alt="Zenthor"
      height={size}
      priority
      src="/brand/zenthor-symbol-negative.png"
      width={size}
    />
  );
}
