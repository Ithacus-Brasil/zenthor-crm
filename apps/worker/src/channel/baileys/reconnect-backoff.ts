export function computeReconnectDelay(attempt: number): number {
  const exponent = Math.max(0, Math.floor(attempt) - 1);
  return Math.min(1000 * 2 ** exponent, 60_000);
}
