export type ProductPhotoRow = {
  product_id: string;
  variant_id: string | null;
  count?: number | string;
};

export function photoCountKey(productId: string, variantId: string | null) {
  return `${productId}:${variantId ?? ''}`;
}

export function buildPhotoCounts(
  rows: readonly ProductPhotoRow[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = photoCountKey(row.product_id, row.variant_id);
    counts.set(key, (counts.get(key) ?? 0) + Number(row.count ?? 1));
  }
  return counts;
}
