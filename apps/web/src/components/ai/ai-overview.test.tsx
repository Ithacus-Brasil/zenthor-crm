// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiOverview } from './ai-overview';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  setAiEnabledAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

describe('AiOverview', () => {
  it('shows the monthly summary and links to each settings section', () => {
    render(
      <AiOverview
        enabled
        summary={{ responseCount: 1234, testCount: 5, costUsd: 1.5 }}
        updatedLabel="Última alteração: hoje às 08:20"
      />,
    );

    expect(screen.getByRole('heading', { name: 'Geral' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'IA no ar' })).toBeTruthy();
    expect(screen.getByText('1.234')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('US$ 1,50')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Ver registros' }).getAttribute('href'),
    ).toBe('/ia/registros');

    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([
      '/ia/registros',
      '/ia/passagem',
      '/ia/pagamento',
      '/ia/perguntas-frequentes',
      '/ajustes/mensagens-automaticas',
    ]);
    expect(screen.queryByRole('button', { name: 'Salvar alterações' })).toBe(
      null,
    );
  });

  it('explains when the monthly summary could not be loaded', () => {
    render(
      <AiOverview
        enabled={false}
        summary={null}
        updatedLabel="Sem alterações"
      />,
    );

    expect(
      screen.getByText('Não foi possível carregar o resumo do mês.'),
    ).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'IA desligada' })).toBeTruthy();
  });
});
