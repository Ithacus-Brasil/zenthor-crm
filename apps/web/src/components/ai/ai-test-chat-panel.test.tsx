// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@/test-utils';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runAiTestTurnAction } from '@/app/(app)/ia/test-chat-actions';
import { AiTestChatPanel } from './ai-test-chat-panel';

vi.mock('@/app/(app)/ia/test-chat-actions', () => ({
  runAiTestTurnAction: vi.fn(),
}));

const contact = {
  name: 'Paulo',
  city: 'Anápolis',
  modelInterest: {
    productId: '00000000-0000-4000-8000-000000000001',
    label: 'Zenthor ZTX',
  },
  inGoiania: null,
  purchaseType: null,
  paymentInterest: [],
  colorInterest: null,
  usage: null,
  dailyDistanceKm: null,
};

const reply = {
  ok: true as const,
  turnId: '00000000-0000-4000-8000-000000000010',
  messages: ['Olá, Paulo!'],
  transitionMessage: null,
  sellerName: null,
  annotations: ['Regra: responder com gentileza'],
  contact,
  error: null,
};

describe('AiTestChatPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('crypto', {
      randomUUID: vi
        .fn()
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000021')
        .mockReturnValueOnce('00000000-0000-4000-8000-000000000022')
        .mockReturnValue('00000000-0000-4000-8000-000000000023'),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('sends a customer message, shows waiting, and renders reply annotations', async () => {
    let resolveTurn: (value: typeof reply) => void = () => {};
    vi.mocked(runAiTestTurnAction).mockReturnValue(
      new Promise((resolve) => {
        resolveTurn = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<AiTestChatPanel enabled visible />);

    await user.type(
      screen.getByRole('textbox', {
        name: 'Escreva como se fosse o cliente',
      }),
      'Oi',
    );
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(screen.getByText('digitando…')).toBeTruthy();
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Escreva como se fosse o cliente',
        }) as HTMLTextAreaElement
      ).disabled,
    ).toBe(true);
    resolveTurn(reply);

    expect(await screen.findByText('Olá, Paulo!')).toBeTruthy();
    expect(screen.getByText('Regra: responder com gentileza')).toBeTruthy();
    expect(runAiTestTurnAction).toHaveBeenCalledWith({
      sessionId: '00000000-0000-4000-8000-000000000021',
      transcript: [{ role: 'customer', text: 'Oi' }],
      contact: {
        name: null,
        city: null,
        modelInterestProductId: null,
        inGoiania: null,
        purchaseType: null,
        paymentInterest: [],
        colorInterest: null,
        usage: null,
        dailyDistanceKm: null,
      },
    });
  });

  it('sends saved qualification slots with the next turn', async () => {
    vi.mocked(runAiTestTurnAction)
      .mockResolvedValueOnce({
        ...reply,
        contact: {
          ...contact,
          inGoiania: true,
          purchaseType: 'own_use' as const,
          paymentInterest: ['pix', 'credit_card'] as (
            'pix' | 'credit_card' | 'financing' | 'other'
          )[],
          colorInterest: 'Azul',
          usage: 'work' as const,
          dailyDistanceKm: 25,
        },
      })
      .mockResolvedValueOnce(reply);
    const user = userEvent.setup();
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    });

    await user.type(composer, 'Oi');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('Olá, Paulo!');
    await user.type(composer, 'Posso ir amanhã?');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(runAiTestTurnAction).toHaveBeenCalledTimes(2));

    expect(runAiTestTurnAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        contact: {
          name: 'Paulo',
          city: 'Anápolis',
          modelInterestProductId: '00000000-0000-4000-8000-000000000001',
          inGoiania: true,
          purchaseType: 'own_use',
          paymentInterest: ['pix', 'credit_card'],
          colorInterest: 'Azul',
          usage: 'work',
          dailyDistanceKm: 25,
        },
      }),
    );
  });

  it('clears transcript, annotations, contact and starts a new session', async () => {
    vi.mocked(runAiTestTurnAction).mockResolvedValue(reply);
    const user = userEvent.setup();
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    });

    await user.type(composer, 'Oi');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText('Olá, Paulo!');
    await user.click(screen.getByRole('button', { name: 'Limpar' }));

    expect(
      screen.getByText(
        'Escreva como se fosse um cliente para ver como a IA responde.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Regra: responder com gentileza')).toBeNull();

    await user.type(composer, 'Outra conversa');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(runAiTestTurnAction).toHaveBeenCalledTimes(2));
    expect(runAiTestTurnAction).toHaveBeenLastCalledWith({
      sessionId: '00000000-0000-4000-8000-000000000022',
      transcript: [{ role: 'customer', text: 'Outra conversa' }],
      contact: {
        name: null,
        city: null,
        modelInterestProductId: null,
        inGoiania: null,
        purchaseType: null,
        paymentInterest: [],
        colorInterest: null,
        usage: null,
        dailyDistanceKm: null,
      },
    });
  });

  it.each([
    [
      'Marina',
      'Conversa passada para Marina. A IA não responde mais. Clique em Limpar para testar de novo.',
    ],
    [
      null,
      'Conversa passada para um vendedor. A IA não responde mais. Clique em Limpar para testar de novo.',
    ],
  ] as const)(
    'stops the test chat after handing off to %s',
    async (sellerName, handoffNotice) => {
      vi.mocked(runAiTestTurnAction).mockResolvedValue({
        ...reply,
        transitionMessage: 'Vou te passar para Marina.',
        sellerName,
        annotations: ['Passaria para Marina · cliente pediu uma pessoa'],
      });
      const user = userEvent.setup();
      render(<AiTestChatPanel enabled visible />);
      const composer = screen.getByRole('textbox', {
        name: 'Escreva como se fosse o cliente',
      }) as HTMLTextAreaElement;

      await user.type(composer, 'Quero falar com uma pessoa');
      await user.click(screen.getByRole('button', { name: 'Enviar' }));

      expect(
        await screen.findByText('Vou te passar para Marina.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Mensagem de transição (enviada pelo sistema)'),
      ).toBeTruthy();
      expect(screen.getByText(handoffNotice)).toBeTruthy();
      expect(composer.disabled).toBe(true);
      expect(
        (screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);

      await user.click(screen.getByRole('button', { name: 'Limpar' }));

      expect(screen.queryByText(handoffNotice)).toBeNull();
      expect(composer.disabled).toBe(false);
    },
  );

  it('shows errors in the thread without adding them to the transcript', async () => {
    vi.mocked(runAiTestTurnAction)
      .mockResolvedValueOnce({ ok: false, error: 'not_configured' })
      .mockResolvedValueOnce(reply);
    const user = userEvent.setup();
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    });

    await user.type(composer, 'Oi');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(
      await screen.findByText(
        'A IA de teste não está configurada: falta a chave da OpenAI no servidor.',
      ),
    ).toBeTruthy();

    await user.type(composer, 'Mais uma pergunta');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(runAiTestTurnAction).toHaveBeenCalledTimes(2));
    expect(runAiTestTurnAction).toHaveBeenLastCalledWith(
      expect.objectContaining({
        transcript: [
          { role: 'customer', text: 'Oi' },
          { role: 'customer', text: 'Mais uma pergunta' },
        ],
      }),
    );
  });

  it('disables sending at 40 transcript items', async () => {
    vi.mocked(runAiTestTurnAction).mockResolvedValue({
      ...reply,
      messages: Array.from({ length: 39 }, (_, index) => `Resposta ${index}`),
    });
    const user = userEvent.setup();
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    });

    await user.type(composer, 'Mensagem inicial');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(
      await screen.findByText('Limpe a conversa para continuar testando.'),
    ).toBeTruthy();
    expect((composer as HTMLTextAreaElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it.each([
    ['empty after trimming', '   '],
    ['over 2000 characters', 'x'.repeat(2001)],
  ])('does not append or send input that is %s', (_, text) => {
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    }) as HTMLTextAreaElement;

    expect(composer.maxLength).toBe(2000);
    fireEvent.change(composer, { target: { value: text } });
    fireEvent.submit(composer.closest('form')!);

    expect(runAiTestTurnAction).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Escreva como se fosse um cliente para ver como a IA responde.',
      ),
    ).toBeTruthy();
    expect(composer.value).toBe(text);
  });

  it('accepts a message of exactly 2000 trimmed characters', async () => {
    vi.mocked(runAiTestTurnAction).mockResolvedValue(reply);
    const text = 'x'.repeat(2000);
    render(<AiTestChatPanel enabled visible />);
    const composer = screen.getByRole('textbox', {
      name: 'Escreva como se fosse o cliente',
    }) as HTMLTextAreaElement;

    fireEvent.change(composer, { target: { value: text } });
    fireEvent.submit(composer.closest('form')!);

    await waitFor(() =>
      expect(runAiTestTurnAction).toHaveBeenCalledWith(
        expect.objectContaining({
          transcript: [{ role: 'customer', text }],
        }),
      ),
    );
  });

  it('does not show the panel entry point on the records route', () => {
    render(<AiTestChatPanel enabled visible={false} />);
    expect(screen.queryByRole('button', { name: 'Testar a IA' })).toBeNull();
  });
});
