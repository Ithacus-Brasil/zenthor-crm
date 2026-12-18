// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { FormActionState } from '@/lib/forms';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useActionToast } from './use-action-toast';

const mocks = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock('@/lib/notify', () => ({
  notify: mocks,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function ActionToastHarness() {
  const [state, setState] = useState<FormActionState>(null);
  const [, setRevision] = useState(0);
  useActionToast(state, 'Alterações salvas.');

  return (
    <>
      <button onClick={() => setState({ ok: true })} type="button">
        Sucesso
      </button>
      <button
        onClick={() => setState({ error: 'Falha ao salvar.' })}
        type="button"
      >
        Erro
      </button>
      <button
        onClick={() => setRevision((revision) => revision + 1)}
        type="button"
      >
        Renderizar novamente
      </button>
    </>
  );
}

describe('useActionToast', () => {
  it('shows success once for each new state identity', () => {
    render(<ActionToastHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Sucesso' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Renderizar novamente' }),
    );

    expect(mocks.success).toHaveBeenCalledOnce();
    expect(mocks.success).toHaveBeenCalledWith('Alterações salvas.');
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('shows new action errors as toasts', () => {
    render(<ActionToastHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Erro' }));

    expect(mocks.error).toHaveBeenCalledOnce();
    expect(mocks.error).toHaveBeenCalledWith('Falha ao salvar.');
    expect(mocks.success).not.toHaveBeenCalled();
  });
});
