import { ptBR } from '@/lib/i18n/pt-BR';

export type PipelineActionKind = 'move' | 'won' | 'lost';
export type PipelineRpcError = { code?: string; message?: string } | null;

const pipelineErrors = {
  outOfStock:
    'Essa cor está sem estoque. Atualize o estoque ou escolha outra cor.',
  contactMissing: ptBR.contacts.errors.notFound,
  alreadyWon: 'Este negócio já tem uma venda não revertida.',
  permission: ptBR.contacts.errors.permission,
  stageTerminal: ptBR.contacts.errors.stageTerminal,
  saleRevert: ptBR.contacts.errors.stageSaleRevert,
};

const messages: Record<string, string> = {
  'Sale value must be greater than zero':
    'O valor total deve ser maior que zero.',
  'Sale date must be today or earlier': 'A data da venda não pode ser futura.',
  'Payment method is required': 'Selecione a forma de pagamento.',
  'Payment method is not available': 'Selecione a forma de pagamento.',
  'Down payment must be between zero and sale value':
    'A entrada não pode ser maior que o valor total.',
  'Down payment card requires a positive down payment':
    'Informe a entrada para Entrada + cartão.',
  'Installments require card payment':
    'Parcelas estão disponíveis apenas para cartão.',
  'Installments must be between 1 and 24': 'Escolha de 1 a 24 parcelas.',
  'Delivery date cannot be before sale date':
    'A entrega não pode acontecer antes da venda.',
  'Sale note cannot exceed 1000 characters':
    'A observação deve ter até 1.000 caracteres.',
  'Lost reason is required': 'Selecione o motivo da perda.',
  'Lost comment cannot exceed 1000 characters':
    'O comentário deve ter até 1.000 caracteres.',
  'Recovery date cannot be in the past':
    'A data de retomada não pode estar no passado.',
  'Lost reason must be active': 'Este motivo não está mais disponível.',
  'Expected price must be nonnegative':
    'O valor esperado não pode ser negativo.',
  'Where cannot exceed 200 characters': 'O local deve ter até 200 caracteres.',
  'Variant is required for unavailable reason':
    'Selecione o modelo e a cor desejados.',
};

export function mapPipelineRpcError(
  error: PipelineRpcError,
  fallback: string,
  action: PipelineActionKind,
) {
  if (error?.code === '42501') {
    if (error.message === 'Sale must be reverted first') {
      return pipelineErrors.saleRevert;
    }
    return error.message === 'Contact is not visible'
      ? pipelineErrors.contactMissing
      : pipelineErrors.permission;
  }
  if (
    action === 'move' &&
    error?.message === 'Use mark_won or mark_lost for terminal stages'
  ) {
    return pipelineErrors.stageTerminal;
  }
  if (error?.message === 'Contact already has an unreverted sale') {
    return pipelineErrors.alreadyWon;
  }
  if (action === 'won' && error?.code === '23514') {
    return pipelineErrors.outOfStock;
  }
  return (error?.message && messages[error.message]) || fallback;
}
