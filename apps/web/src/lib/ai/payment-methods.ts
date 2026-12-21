export function paymentMethodKey(
  label: string,
  existingKeys: string[],
): string {
  const slug =
    label
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40)
      .replace(/_+$/g, '') || 'forma_pagamento';
  const keys = new Set(existingKeys);

  if (!keys.has(slug)) return slug;

  for (let suffix = 2; ; suffix += 1) {
    const suffixText = `_${suffix}`;
    const base = slug.slice(0, 40 - suffixText.length).replace(/_+$/g, '');
    const candidate = `${base}${suffixText}`;
    if (!keys.has(candidate)) return candidate;
  }
}
