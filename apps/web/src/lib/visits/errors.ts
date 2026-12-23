import { ptBR } from '@/lib/i18n/pt-BR';

type RpcError = {
  code?: string;
  message?: string;
};

const errors: Array<[string, string]> = [
  [
    'Visit outside opening hours',
    'A loja está fechada neste horário. Escolha outro dia ou horário.',
  ],
  ['Visit must be scheduled in the future', 'Escolha um horário futuro.'],
  [
    'Visit duration must be between 15 and 240 minutes',
    'Selecione uma duração válida.',
  ],
  [
    'Contact already has a scheduled visit',
    'Este contato já tem uma visita agendada. Remarque a visita existente.',
  ],
  [
    'Won contacts cannot schedule visits',
    'Não é possível agendar uma visita para um negócio ganho.',
  ],
  [
    'Scheduling for another seller requires contacts.reassign',
    'Você não tem permissão para agendar para outro vendedor.',
  ],
  [
    'Scheduling a visit for an unassigned contact requires contacts.claim',
    ptBR.contacts.errors.claimPermission,
  ],
  ['Seller must be active', 'Selecione um vendedor ativo.'],
  ['Visit is not scheduled', 'Esta visita não está mais agendada.'],
  ['Visit has not happened yet', 'A data desta visita ainda não chegou.'],
  ['Visit has not started yet', 'A visita ainda não começou.'],
  ['Visit is not visible', 'Você não tem acesso a esta visita.'],
  ['Contact is not visible', 'Você não tem acesso a este contato.'],
  [
    'Visit scheduled stage must be active',
    'A etapa Visita agendada está indisponível.',
  ],
  ['Attended stage must be active', 'A etapa Compareceu está indisponível.'],
  [
    'Negotiating stage must be active',
    'A etapa Em negociação está indisponível.',
  ],
  ['Product must be active', 'O modelo selecionado não está ativo.'],
];

export function mapVisitRpcError(
  error: RpcError,
  fallback = 'Não foi possível salvar a visita.',
) {
  const message = error.message ?? '';
  const mapped = errors.find(([needle]) => message.includes(needle));
  if (mapped) return mapped[1];
  if (error.code === '42501') return 'Você não tem permissão para esta ação.';
  return fallback;
}
