export const contactTypingWindowMs = 15_000;

export function isContactTyping(
  contactTypingAt: string | null | undefined,
  now = Date.now(),
) {
  if (!contactTypingAt) return false;
  const timestamp = Date.parse(contactTypingAt);
  if (!Number.isFinite(timestamp)) return false;

  const age = now - timestamp;
  return age >= 0 && age < contactTypingWindowMs;
}
