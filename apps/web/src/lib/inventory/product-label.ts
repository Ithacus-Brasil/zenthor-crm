export function productLabel(product: {
  brand: string;
  model: string;
  version: string | null;
}) {
  return [product.brand, product.model, product.version]
    .filter(Boolean)
    .join(' ');
}
