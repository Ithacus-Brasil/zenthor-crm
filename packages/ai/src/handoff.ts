export const HANDOFF_REASONS = [
  'price_question',
  'human_request',
  'negotiation',
  'financing',
  'resale',
  'cannot_answer',
  'other_city',
  'qualified',
  'visit_scheduled',
  'other',
  'workshop',
] as const;

export type HandoffReason = (typeof HANDOFF_REASONS)[number];

export function handoffClosingMessage(
  reason: HandoffReason,
  storeOpen: boolean,
): string | null {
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
