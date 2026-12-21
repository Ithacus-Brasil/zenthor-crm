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
      '/ia/passagem',
    ]);
    expect(aiNavGroups[1]?.items.map(({ href }) => href)).toEqual([
      '/ia/pagamento',
      '/ia/perguntas-frequentes',
      '/ia/diferenciais',
    ]);
    expect(aiNavGroups[1]?.items[2]).toEqual({
      href: '/ia/diferenciais',
      label: 'Diferenciais dos produtos',
    });
    expect(aiNavGroups[2]?.items).toEqual([
      {
        href: '/ajustes/mensagens-automaticas',
        label: 'Mensagens automáticas',
      },
    ]);
    expect(aiNavGroups[3]?.items[0]?.href).toBe('/ia/registros');
  });
});
