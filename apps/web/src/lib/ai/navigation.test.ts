import { describe, expect, it } from 'vitest';
import { aiNavGroups } from './navigation';

describe('AI settings navigation', () => {
  it('groups the IA routes and leaves automatic messages under Ajustes', () => {
    expect(aiNavGroups.map(({ label }) => label)).toEqual([
      'COMPORTAMENTO',
      'CONHECIMENTO',
      'MENSAGENS',
      'ACOMPANHAMENTO',
    ]);
    expect(aiNavGroups[0]?.items.map(({ href }) => href)).toEqual([
      '/ia/instrucoes',
      '/ia/tom-de-voz',
      '/ia/regras',
      '/ia/qualificacao',
      '/ia/passagem',
    ]);
    expect(aiNavGroups[1]?.items.map(({ href }) => href)).toEqual([
      '/ia/loja',
      '/ia/pagamento',
      '/ia/perguntas-frequentes',
      '/ia/cidades',
    ]);
    expect(aiNavGroups[2]?.items).toEqual([
      {
        href: '/ajustes/mensagens-automaticas',
        label: 'Mensagens automáticas',
      },
    ]);
    expect(aiNavGroups[3]?.items[0]?.href).toBe('/ia/registros');
  });
});
