import { describe, expect, it } from 'vitest';
import { mapPipelineRpcError } from './errors';

describe('mapPipelineRpcError', () => {
  it('maps T5.1 movement errors to the existing pt-BR messages', () => {
    expect(
      mapPipelineRpcError(
        { code: '42501', message: 'Sale must be reverted first' },
        'fallback',
        'move',
      ),
    ).toBe('Desfaça a venda antes de mover este contato.');
    expect(
      mapPipelineRpcError(
        {
          code: '22023',
          message: 'Use mark_won or mark_lost for terminal stages',
        },
        'fallback',
        'move',
      ),
    ).toBe('Use Marcar como ganho/perdido para esta etapa.');
  });

  it('maps out-of-stock and lost-reason errors', () => {
    expect(mapPipelineRpcError({ code: '23514' }, 'fallback', 'won')).toBe(
      'Essa cor está sem estoque. Atualize o estoque ou escolha outra cor.',
    );
    expect(
      mapPipelineRpcError(
        {
          code: '22023',
          message: 'Variant is required for unavailable reason',
        },
        'fallback',
        'lost',
      ),
    ).toBe('Selecione o modelo e a cor desejados.');
  });

  it('maps unavailable payment methods to the existing selection message', () => {
    expect(
      mapPipelineRpcError(
        { code: '22023', message: 'Payment method is not available' },
        'fallback',
        'won',
      ),
    ).toBe('Selecione a forma de pagamento.');
    expect(
      mapPipelineRpcError(
        {
          code: '22023',
          message: 'Down payment card requires a positive down payment',
        },
        'fallback',
        'won',
      ),
    ).toBe('Informe a entrada para Entrada + cartão.');
    expect(
      mapPipelineRpcError(
        { code: '22023', message: 'Installments require card payment' },
        'fallback',
        'won',
      ),
    ).toBe('Parcelas estão disponíveis apenas para cartão.');
  });

  it('uses the fallback for unmapped errors', () => {
    expect(
      mapPipelineRpcError(
        { code: 'XX000', message: 'Unexpected error' },
        'Não foi possível concluir.',
        'lost',
      ),
    ).toBe('Não foi possível concluir.');
  });
});
