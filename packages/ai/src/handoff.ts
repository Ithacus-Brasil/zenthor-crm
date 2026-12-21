export const HANDOFF_REASONS = [
  'price_question',
  'human_request',
  'negotiation',
  'financing',
  'wrong_number',
  'spam',
  'no_interest',
  'just_curious',
  'resale',
  'cannot_answer',
  'other_city',
  'qualified',
  'visit_scheduled',
  'other',
  'workshop',
] as const;

export type HandoffReason = (typeof HANDOFF_REASONS)[number];

export const DISQUALIFYING_HANDOFF_REASONS = [
  'financing',
  'wrong_number',
  'spam',
  'no_interest',
  'just_curious',
] as const satisfies readonly HandoffReason[];

export type DisqualifyingHandoffReason =
  (typeof DISQUALIFYING_HANDOFF_REASONS)[number];

const disqualifyingHandoffReasons = new Set<string>(
  DISQUALIFYING_HANDOFF_REASONS,
);

export function isDisqualifyingReason(
  reason: string | null | undefined,
): reason is DisqualifyingHandoffReason {
  return typeof reason === 'string' && disqualifyingHandoffReasons.has(reason);
}

export function handoffClosingMessage(
  reason: HandoffReason,
  storeOpen: boolean,
): string | null {
  if (
    reason === 'financing' ||
    reason === 'wrong_number' ||
    reason === 'spam' ||
    reason === 'no_interest' ||
    reason === 'just_curious'
  ) {
    return null;
  }

  if (reason === 'workshop') {
    return 'Vou te passar para o nosso time da oficina, que vai te ajudar a resolver.';
  }

  if (reason === 'price_question' || reason === 'human_request') {
    return storeOpen
      ? 'Um dos nossos vendedores já te chama aqui.'
      : 'Um dos nossos vendedores te chama assim que a loja abrir.';
  }

  return storeOpen ? null : 'Nosso time te chama assim que a loja abrir.';
}
