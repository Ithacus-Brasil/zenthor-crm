// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiPageHeader } from './ai-page-header';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  setAiEnabled: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  setAiEnabledAction: mocks.setAiEnabled,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AiPageHeader', () => {
  it('asks for confirmation before turning the AI on', async () => {
    mocks.setAiEnabled.mockResolvedValue({ ok: true });
    render(
      <AiPageHeader
        description="O que a IA sempre faz e o que nunca faz."
        enabled={false}
        title="Regras"
      />,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'IA desligada' }));

    expect(screen.getByRole('heading', { name: 'Ligar a IA?' })).toBeTruthy();
    expect(
      screen.getByText(
        'Ela vai começar a responder os novos contatos no WhatsApp.',
      ),
    ).toBeTruthy();
    expect(mocks.setAiEnabled).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ligar IA' }));
      await Promise.resolve();
    });

    expect(mocks.setAiEnabled).toHaveBeenCalledWith(true);
  });

  it('turns the AI off immediately without a confirmation dialog', async () => {
    mocks.setAiEnabled.mockResolvedValue({ ok: true });
    render(
      <AiPageHeader
        description="Como a IA escreve."
        enabled
        title="Tom de voz"
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: 'IA no ar' }));
      await Promise.resolve();
    });

    expect(mocks.setAiEnabled).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
