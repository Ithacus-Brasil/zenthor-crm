// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AutomationMessagesSettings,
  type AutomationMessageSettingsData,
} from './automation-messages-settings';

const mocks = vi.hoisted(() => ({
  updateMessage: vi.fn(),
  updateGlobal: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ajustes/automation-messages-actions', () => ({
  updateAutomationMessageAction: mocks.updateMessage,
  updateAutomationsEnabledAction: mocks.updateGlobal,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const data: AutomationMessageSettingsData = {
  globalEnabled: true,
  canEditGlobal: false,
  storeName: 'Loja Centro',
  m5: {
    enabled: true,
    template: 'Olá, {name}! {model} na {store_name} às {time}.',
    at: '08:00',
  },
  m6: {
    enabled: false,
    template: 'Lembrete às {time}, {name}.',
    minutesBefore: 30,
  },
};

describe('AutomationMessagesSettings', () => {
  it('previews sample values and exposes the global switch as read-only', () => {
    const { container } = render(<AutomationMessagesSettings {...data} />);

    expect(container.textContent).toContain(
      'Olá, Diego! ZTX Pro na Loja Centro às 10h.',
    );
    expect(container.textContent).toContain(
      '{time}: horário da próxima visita',
    );
    expect(container.textContent).toContain(
      'Não é enviada se a visita foi marcada no mesmo dia, se o cliente já mandou mensagem no dia, fora do horário da loja (vai no primeiro horário aberto) ou se o contato pediu para não receber mensagens.',
    );
    expect(container.textContent).toContain(
      'Cada visita pode ligar ou desligar o lembrete. Não é enviado se a visita foi marcada com menos de 2 horas de antecedência.',
    );
    expect(screen.getByRole('status').textContent).toBe('Ligado');
    expect(
      screen.queryByRole('switch', {
        name: 'Mensagens automáticas ligadas',
      }),
    ).toBeNull();
    expect(screen.getByRole('switch', { name: 'Ativada' })).not.toBeNull();
  });

  it('flags unknown variables and disables saving the invalid template', () => {
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: 'Olá, {nome}!' },
    });

    expect(screen.getByRole('alert').textContent).toBe(
      'Variável desconhecida: nome',
    );
    expect(
      (
        screen.getAllByRole('button', {
          name: 'Salvar',
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('requires literal text and disables saving variables-only templates', () => {
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: ' {name} {model} ' },
    });

    expect(screen.getByRole('alert').textContent).toBe('Informe uma mensagem.');
    expect(
      (
        screen.getAllByRole('button', {
          name: 'Salvar',
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('saves valid message settings through the server action', async () => {
    mocks.updateMessage.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: 'Bom dia, {name}! Sua visita é às {time}.' },
    });

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Salvar' })[0]!);
      await Promise.resolve();
    });

    expect(mocks.updateMessage).toHaveBeenCalledOnce();
    const formData = mocks.updateMessage.mock.calls[0]?.[0] as FormData;
    expect(formData.get('code')).toBe('M5');
    expect(formData.get('at')).toBe('08:00');
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it('shows an editable global switch only to settings editors', () => {
    render(<AutomationMessagesSettings {...data} canEditGlobal />);

    expect(
      screen.getByRole('switch', {
        name: 'Mensagens automáticas ligadas',
      }),
    ).not.toBeNull();
  });
});
