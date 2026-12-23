import { describe, expect, it } from 'vitest';
import { mapVisitRpcError } from './errors';

describe('mapVisitRpcError', () => {
  it.each([
    [
      'Visit outside opening hours',
      'A loja está fechada neste horário. Escolha outro dia ou horário.',
    ],
    ['Visit must be scheduled in the future', 'Escolha um horário futuro.'],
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
      'Você não tem permissão para assumir contatos sem responsável.',
    ],
    ['Contact is not visible', 'Você não tem acesso a este contato.'],
  ])('maps %s', (message, expected) => {
    expect(mapVisitRpcError({ message })).toBe(expected);
  });

  it('maps permission-denied errors and uses the fallback', () => {
    expect(mapVisitRpcError({ code: '42501' })).toBe(
      'Você não tem permissão para esta ação.',
    );
    expect(mapVisitRpcError({ message: 'unknown' }, 'Falha')).toBe('Falha');
  });
});
