import { ptBR } from '@/lib/i18n/pt-BR';

const disqualifyingHandoffReasons = [
  'financing',
  'wrong_number',
  'spam',
  'no_interest',
  'just_curious',
] as const;

type DisqualifyingHandoffReason = (typeof disqualifyingHandoffReasons)[number];

const labels = ptBR.aiSettings.testChat.annotations.handoffReasons;

export function isDisqualifyingHandoffReason(
  value: string | null | undefined,
): value is DisqualifyingHandoffReason {
  return disqualifyingHandoffReasons.some((reason) => reason === value);
}

export function handoffReasonLabel(value: string | null | undefined) {
  if (!value || !Object.hasOwn(labels, value)) return null;
  const label = labels[value as keyof typeof labels];
  return `${label.charAt(0).toLocaleUpperCase('pt-BR')}${label.slice(1)}`;
}
