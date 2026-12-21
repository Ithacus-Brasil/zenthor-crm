const forbiddenPriceDependencyPattern =
  /\b(muda|mudam|varia|variam|depende|dependem)\b[^.!?]{0,40}\b(modelo|modelos|cor|cores)\b/;
const forbiddenPriceEqualityPattern =
  /\b(mesmo preco|mesmo valor|preco igual|todos custam)\b/;

export function hasForbiddenPricePhrase(text: string): boolean {
  const normalized = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR');

  return (
    forbiddenPriceDependencyPattern.test(normalized) ||
    forbiddenPriceEqualityPattern.test(normalized)
  );
}
