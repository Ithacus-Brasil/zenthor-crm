const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 60 * 60 * 1_000;

export function computeBackoff(attempts: number): number {
  const exponent = Math.max(0, attempts - 1);

  return Math.min(BASE_DELAY_MS * 2 ** exponent, MAX_DELAY_MS);
}
