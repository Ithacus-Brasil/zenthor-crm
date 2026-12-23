// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AutomationMessagesSettings,
  type AutomationMessageSettingsData,
} from './automation-messages-settings';

const mocks = vi.hoisted(() => ({
  updateMessage: vi.fn(),
  updateFollowUp: vi.fn(),
  updateGlobal: vi.fn(),
  setImages: vi.fn().mockResolvedValue({ ok: true }),
  loadGallery: vi.fn().mockResolvedValue([]),
  loadSavedFiles: vi.fn().mockResolvedValue([]),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ajustes/automation-messages-actions', () => ({
  updateAutomationMessageAction: mocks.updateMessage,
  updateAutomationsEnabledAction: mocks.updateGlobal,
  updateFollowUpSettingsAction: mocks.updateFollowUp,
  setAutomationMessageImagesAction: mocks.setImages,
}));

vi.mock('@/app/(app)/conversas/gallery-actions', () => ({
  loadConversationGalleryAction: mocks.loadGallery,
}));

vi.mock('@/app/(app)/estoque/saved-files-actions', () => ({
  loadConversationSavedFilesAction: mocks.loadSavedFiles,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function waitForAutosave() {
  await act(async () => {
    vi.advanceTimersByTime(800);
    await Promise.resolve();
    await Promise.resolve();
  });
}

const data: AutomationMessageSettingsData = {
  globalEnabled: true,
  canEditGlobal: false,
  canEditTemplates: true,
  automationImages: {
    M5: [],
    M7: [],
    M8: [],
    M9: [],
    M10: [],
    M11: [],
  },
  storeName: 'Loja Centro',
  m5: {
    enabled: true,
    template: 'Olá, {name}! {model} na {store_name} às {time}.',
    at: '08:00',
  },
  m7: {
    enabled: true,
    template: 'Obrigado pela visita, {name}! {model}.',
    at: '10:00',
  },
  m8: {
    enabled: true,
    template: 'Sentimos sua falta, {name}!',
  },
  m9: {
    enabled: true,
    template: 'Olá, {name}! Ficou alguma dúvida sobre {model}?',
    days: [1, 3, 7],
    aiWritten: false,
  },
  m10: {
    enabled: true,
    template: 'Oi, {name}! Ainda procura a {model}?',
    at: '10:00',
  },
  m11: {
    enabled: true,
    template: 'Oi, {name}! A {model} chegou na {store_name}.',
  },
  autoLostDays: 7,
};

describe('AutomationMessagesSettings', () => {
  it('renders image controls for each supported automation message', () => {
    render(<AutomationMessagesSettings {...data} />);

    expect(screen.getAllByText('Imagens (até 5)')).toHaveLength(6);
    expect(
      screen.getAllByText('Nenhuma imagem. As imagens vão junto com o texto.'),
    ).toHaveLength(6);
    expect(screen.getByText('Enviadas logo depois do texto.')).not.toBeNull();
    expect(
      screen.getAllByText(
        'Já vêm anexadas na tarefa; o vendedor revisa antes de enviar.',
      ),
    ).toHaveLength(5);
  });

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
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent === 'Ligado'),
    ).toBe(true);
    expect(
      screen.queryByRole('switch', {
        name: 'Mensagens automáticas ligadas',
      }),
    ).toBeNull();
    expect(screen.getByRole('switch', { name: 'Ativada' })).not.toBeNull();
  });

  it('flags unknown variables and does not autosave the invalid template', async () => {
    vi.useFakeTimers();
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: 'Olá, {nome}!' },
    });
    await waitForAutosave();

    expect(screen.getByRole('alert').textContent).toBe(
      'Variável desconhecida: nome',
    );
    expect(mocks.updateMessage).not.toHaveBeenCalled();
    expect(
      screen.getByText('Não salvo: corrija os campos destacados.'),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();
  });

  it('requires literal text and does not autosave variables-only templates', async () => {
    vi.useFakeTimers();
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: ' {name} {model} ' },
    });
    await waitForAutosave();

    expect(screen.getByRole('alert').textContent).toBe('Informe uma mensagem.');
    expect(mocks.updateMessage).not.toHaveBeenCalled();
  });

  it('autosaves a valid message once the user stops typing', async () => {
    vi.useFakeTimers();
    mocks.updateMessage.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: 'Bom dia, {name}!' },
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    fireEvent.change(m5Template!, {
      target: { value: 'Bom dia, {name}! Sua ação para amanhã é às {time}.' },
    });
    expect(mocks.updateMessage).not.toHaveBeenCalled();

    await waitForAutosave();

    expect(mocks.updateMessage).toHaveBeenCalledOnce();
    expect(
      (mocks.updateMessage.mock.calls[0]?.[0] as FormData).get('template'),
    ).toBe('Bom dia, {name}! Sua ação para amanhã é às {time}.');
    const formData = mocks.updateMessage.mock.calls[0]?.[0] as FormData;
    expect(formData.get('code')).toBe('M5');
    expect(formData.get('at')).toBe('08:00');
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(screen.getByText('Alterações salvas.')).not.toBeNull();
  });

  it('saves right away when the field loses focus', async () => {
    mocks.updateMessage.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, {
      target: { value: 'Até já, {name}!' },
    });

    await act(async () => {
      fireEvent.blur(m5Template!);
      await Promise.resolve();
    });

    expect(mocks.updateMessage).toHaveBeenCalledOnce();
  });

  it('does not retry a failed autosave until the text changes again', async () => {
    vi.useFakeTimers();
    mocks.updateMessage.mockResolvedValue({ error: 'Falhou.' });
    render(<AutomationMessagesSettings {...data} />);
    const [m5Template] = screen.getAllByLabelText('Mensagem');
    fireEvent.change(m5Template!, { target: { value: 'Oi, {name}!' } });
    await waitForAutosave();
    await waitForAutosave();

    expect(mocks.updateMessage).toHaveBeenCalledOnce();
    expect(
      screen.getAllByRole('status').some((s) => s.textContent === 'Falhou.'),
    ).toBe(true);

    fireEvent.change(m5Template!, { target: { value: 'Oi de novo, {name}!' } });
    await waitForAutosave();
    expect(mocks.updateMessage).toHaveBeenCalledTimes(2);
  });

  it('saves the M9 AI-writing switch on click with the saved template', async () => {
    mocks.updateMessage.mockResolvedValue({ ok: true });
    mocks.updateFollowUp.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);
    const heading = screen.getByRole('heading', {
      name: 'Follow-up de negociação',
    });
    const card = heading.parentElement?.parentElement;
    if (!card) throw new Error('Follow-up settings card was not rendered.');

    expect(
      within(card).getByText(
        'Ligado: a IA escreve cada follow-up a partir da conversa. Se não conseguir, a tarefa usa o texto abaixo.',
      ),
    ).not.toBeNull();
    fireEvent.change(
      document.getElementById('automation-M9-template') as HTMLTextAreaElement,
      { target: { value: 'Rascunho não salvo' } },
    );
    await act(async () => {
      fireEvent.click(
        within(card).getByRole('switch', {
          name: 'Follow-up escrito pela IA',
        }),
      );
      await Promise.resolve();
    });

    const formData = mocks.updateMessage.mock.calls[0]?.[0] as FormData;
    expect(formData.get('code')).toBe('M9');
    expect(formData.get('aiWritten')).toBe('true');
    expect(formData.get('enabled')).toBe(String(data.m9.enabled));
    expect(formData.get('template')).toBe(data.m9.template);
    expect(mocks.updateFollowUp).not.toHaveBeenCalled();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it('reverts the M9 AI-writing switch when saving fails', async () => {
    mocks.updateMessage.mockResolvedValue({ error: 'Falhou' });
    render(<AutomationMessagesSettings {...data} />);
    const toggle = screen.getByRole('switch', {
      name: 'Follow-up escrito pela IA',
    });

    await act(async () => {
      fireEvent.click(toggle);
      await Promise.resolve();
    });

    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  it('shows an editable global switch only to settings editors', () => {
    render(<AutomationMessagesSettings {...data} canEditGlobal />);

    expect(
      screen.getByRole('switch', {
        name: 'Mensagens automáticas ligadas',
      }),
    ).not.toBeNull();
  });

  it('renders suggested message cards with the configured timing and helper text', () => {
    render(<AutomationMessagesSettings {...data} />);

    expect(
      screen.getByRole('heading', {
        name: 'Mensagens sugeridas (o vendedor revisa e envia)',
      }),
    ).not.toBeNull();
    expect(screen.getAllByLabelText('Horário').length).toBe(2);
    expect(
      screen.getByText(
        'Cria a tarefa "Retornar para quem visitou ontem" no dia seguinte à visita, se o cliente não comprou.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'Aparece na tarefa "Reagendar visita" quando a visita é marcada como Não veio.',
      ),
    ).not.toBeNull();
    expect(
      screen.getByLabelText('1º follow-up (dias sem resposta)'),
    ).not.toBeNull();
    expect(
      screen.getByLabelText('Mover para Perdido após (dias)'),
    ).not.toBeNull();
    expect(
      screen.getByText(
        'Começa quando a loja foi a última a falar com um cliente em negociação. Para sozinho quando o cliente responde, quando uma visita é agendada ou quando as mensagens automáticas do contato são pausadas. Depois do último follow-up sem resposta, o negócio vai para Perdido com o motivo "Parou de responder".',
      ),
    ).not.toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Retomada de perdido' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Volta ao estoque' }),
    ).not.toBeNull();
    expect(screen.getByLabelText('Horário da tarefa')).not.toBeNull();
    const m10Card = screen.getByRole('heading', {
      name: 'Retomada de perdido',
    }).parentElement!.parentElement!;
    const m11Card = screen.getByRole('heading', {
      name: 'Volta ao estoque',
    }).parentElement!.parentElement!;
    expect(
      within(m10Card).queryByRole('button', { name: 'Horário' }),
    ).toBeNull();
    expect(
      within(m11Card).queryByRole('button', { name: 'Horário' }),
    ).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Motivos de perda' })
        .getAttribute('href'),
    ).toBe('/ajustes/motivos-de-perda');
    expect(
      screen.getByText(
        '{model} é substituído pelo modelo e pela cor que voltaram ao estoque.',
      ),
    ).not.toBeNull();
  });

  it('autosaves M10 timing and M11 without timing', async () => {
    vi.useFakeTimers();
    mocks.updateMessage.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);

    fireEvent.change(
      screen.getByLabelText('Mensagem', {
        selector: '#automation-M10-template',
      }),
      { target: { value: 'Oi, {name}! Ainda procura {model}?' } },
    );
    await waitForAutosave();
    const m10Form = mocks.updateMessage.mock.calls[0]?.[0] as FormData;
    expect(m10Form.get('code')).toBe('M10');
    expect(m10Form.get('at')).toBe('10:00');

    fireEvent.change(
      screen.getByLabelText('Mensagem', {
        selector: '#automation-M11-template',
      }),
      { target: { value: 'Oi, {name}! {model} chegou!' } },
    );
    await waitForAutosave();
    const m11Form = mocks.updateMessage.mock.calls[1]?.[0] as FormData;
    expect(m11Form.get('code')).toBe('M11');
    expect(m11Form.has('at')).toBe(false);
  });

  it('keeps suggested-message cards read-only without templates.edit', () => {
    render(<AutomationMessagesSettings {...data} canEditTemplates={false} />);

    expect(screen.getAllByText('Somente leitura.').length).toBeGreaterThan(0);
    expect(
      (
        screen.getByLabelText(
          '1º follow-up (dias sem resposta)',
        ) as HTMLInputElement
      ).disabled,
    ).toBe(true);
    expect(
      (document.getElementById('automation-M9-template') as HTMLTextAreaElement)
        .disabled,
    ).toBe(true);
  });

  it('validates increasing M9 days and literal template text before saving', async () => {
    vi.useFakeTimers();
    render(<AutomationMessagesSettings {...data} />);

    fireEvent.change(
      screen.getByLabelText('2º follow-up (dias sem resposta)'),
      {
        target: { value: '1' },
      },
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'Os dias dos follow-ups devem estar entre 1 e 30, em ordem crescente.',
    );
    await waitForAutosave();
    expect(mocks.updateMessage).not.toHaveBeenCalled();
    expect(mocks.updateFollowUp).not.toHaveBeenCalled();

    fireEvent.change(
      document.getElementById('automation-M9-template') as HTMLTextAreaElement,
      { target: { value: ' {name} {model} ' } },
    );
    expect(
      screen
        .getAllByRole('alert')
        .some((alert) => alert.textContent === 'Informe uma mensagem.'),
    ).toBe(true);
  });
  it('saves a message switch on click without storing an unsaved draft', async () => {
    mocks.updateMessage.mockResolvedValue({ ok: true });
    render(<AutomationMessagesSettings {...data} />);
    const m9Template = screen.getAllByLabelText('Mensagem')[2]!;
    fireEvent.change(m9Template, { target: { value: 'Rascunho, {name}' } });

    await act(async () => {
      fireEvent.click(
        screen.getByRole('switch', {
          name: 'Ativada Follow-up de negociação',
        }),
      );
      await Promise.resolve();
    });

    expect(mocks.updateMessage).toHaveBeenCalledOnce();
    const formData = mocks.updateMessage.mock.calls[0]?.[0] as FormData;
    expect(formData.get('code')).toBe('M9');
    expect(formData.get('enabled')).toBe('false');
    expect(formData.get('template')).toBe(data.m9.template);
    expect(formData.get('day3')).toBe('7');
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect((m9Template as HTMLTextAreaElement).value).toBe('Rascunho, {name}');
  });

  it('turns the global switch back on when saving fails', async () => {
    mocks.updateGlobal.mockResolvedValue({ error: 'Falhou.' });
    render(<AutomationMessagesSettings {...data} canEditGlobal />);
    const globalSwitch = screen.getByRole('switch', {
      name: 'Mensagens automáticas ligadas',
    });

    await act(async () => {
      fireEvent.click(globalSwitch);
      await Promise.resolve();
    });

    expect(mocks.updateGlobal).toHaveBeenCalledOnce();
    expect(
      (mocks.updateGlobal.mock.calls[0]?.[0] as FormData).get('enabled'),
    ).toBe('false');
    expect(globalSwitch.getAttribute('aria-checked')).toBe('true');
  });
});
