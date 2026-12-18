// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { SourcesForm } from './sources-forms';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock('@/lib/notify', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('@/app/(app)/ajustes/pipeline-actions', () => ({
  addSourceDetailAction: vi.fn(),
  setSourceDetailActiveAction: vi.fn(),
  updateSourceDetailAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

describe('SourcesForm', () => {
  it('renders the three source groups and never offers delete', async () => {
    const user = userEvent.setup();
    render(
      <SourcesForm
        sources={[
          {
            id: '11111111-1111-4111-8111-111111111111',
            source_type: 'seeds',
            label: 'Indicação',
            active: true,
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            source_type: 'nets',
            label: 'Instagram',
            active: true,
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            source_type: 'spears',
            label: 'Feira',
            active: false,
          },
        ]}
      />,
    );

    expect(screen.getByText('Sementes')).toBeTruthy();
    expect(screen.getByText('Redes')).toBeTruthy();
    expect(screen.getByText('Lanças')).toBeTruthy();

    for (const label of ['Indicação', 'Instagram', 'Feira']) {
      await user.click(
        screen.getByRole('button', { name: `Ações para ${label}` }),
      );
      expect(
        screen.getByRole('menuitem', { name: /Ativar|Desativar/ }),
      ).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'Excluir' })).toBeNull();
      await user.keyboard('{Escape}');
    }
  });
});
