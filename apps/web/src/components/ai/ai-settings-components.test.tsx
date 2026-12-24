// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiFaqsForm } from './ai-faqs-form';
import { AiHandoffForm } from './ai-handoff-form';
import type { AiFaqRow, AiProfileRow, AiSettingsRow } from '@/lib/ai/data';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  saveAiFaqs: vi.fn(),
  setAiEnabled: vi.fn(),
  setRoundRobinPool: vi.fn(),
  updateAiSettings: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  saveAiFaqsAction: mocks.saveAiFaqs,
  setAiEnabledAction: mocks.setAiEnabled,
  setRoundRobinPoolAction: mocks.setRoundRobinPool,
  updateAiSettingsAction: mocks.updateAiSettings,
}));

const settings = {
  enabled: false,
  handoff_on_qualified: true,
  handoff_on_visit_scheduled: true,
  workshop_user_id: null,
  handoff_alert_minutes: 10,
  handoff_notes: '',
  visit_cities: ['Goiânia'],
} as unknown as AiSettingsRow;

function faq(answer = ''): AiFaqRow {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    question: 'Qual é a garantia?',
    answer,
    enabled: false,
    position: 1,
    created_at: '2026-12-14T08:00:00.000Z',
    updated_at: '2026-12-14T08:00:00.000Z',
  };
}

function profile(id: string, fullName: string, order: number): AiProfileRow {
  return {
    id,
    full_name: fullName,
    active: true,
    role_key: 'seller',
    rr_enabled: true,
    rr_order: order,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

beforeEach(() => {
  mocks.saveAiFaqs.mockResolvedValue({ ok: true });
  mocks.setAiEnabled.mockResolvedValue({ ok: true });
  mocks.setRoundRobinPool.mockResolvedValue({ ok: true });
  mocks.updateAiSettings.mockResolvedValue({ ok: true });
});

describe('AI handoff settings', () => {
  it('saves workshop responsibility and response alert settings', async () => {
    const ana = profile('55555555-5555-4555-8555-555555555555', 'Ana', 1);
    render(
      <AiHandoffForm
        profiles={[]}
        workshopProfiles={[ana]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Responsável pela oficina' }),
    );
    fireEvent.click(screen.getByRole('option', { name: 'Ana' }));
    fireEvent.change(
      screen.getByLabelText('Minutos até alertar por falta de resposta'),
      { target: { value: '20' } },
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    expect(mocks.updateAiSettings).toHaveBeenCalledWith(
      'handoff',
      expect.objectContaining({
        workshop_user_id: ana.id,
        handoff_alert_minutes: 20,
      }),
    );
  });

  it('reorders round-robin users and saves the new pool', async () => {
    const ana = profile('55555555-5555-4555-8555-555555555555', 'Ana', 1);
    const bia = profile('66666666-6666-4666-8666-666666666666', 'Bia', 2);
    render(
      <AiHandoffForm
        profiles={[ana, bia]}
        workshopProfiles={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Mover vendedor para cima: Bia',
      }),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    const rows = screen.getAllByRole('listitem');
    expect(rows.map((row) => row.textContent?.slice(0, 4))).toEqual([
      '1Bia',
      '2Ana',
    ]);
    expect(mocks.setRoundRobinPool).toHaveBeenCalledWith([bia.id, ana.id]);
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('reports an empty pool and does not save settings', () => {
    const ana = profile('55555555-5555-4555-8555-555555555555', 'Ana', 1);
    render(
      <AiHandoffForm
        profiles={[ana]}
        workshopProfiles={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Recebe leads: Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect(screen.getByRole('alert').textContent).toBe(
      'Selecione pelo menos um usuário para o rodízio.',
    );
    expect(mocks.updateAiSettings).not.toHaveBeenCalled();
    expect(mocks.setRoundRobinPool).not.toHaveBeenCalled();
  });

  it('saves handoff settings with an unchanged empty rotation', async () => {
    render(
      <AiHandoffForm
        profiles={[]}
        workshopProfiles={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    fireEvent.click(
      screen.getByRole('switch', {
        name: 'Quando a qualificação estiver completa',
      }),
    );

    const saveButton = screen.getByRole('button', {
      name: 'Salvar alterações',
    }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(saveButton);
      await Promise.resolve();
    });

    expect(mocks.updateAiSettings).toHaveBeenCalledWith(
      'handoff',
      expect.objectContaining({ handoff_on_qualified: false }),
    );
    expect(mocks.setRoundRobinPool).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves accented handoff notes', async () => {
    render(
      <AiHandoffForm
        profiles={[]}
        workshopProfiles={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );
    const notes = 'Ação para amanhã é simples.';

    fireEvent.change(document.getElementById('ai-handoff-notes')!, {
      target: { value: notes },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    expect(mocks.updateAiSettings).toHaveBeenCalledWith(
      'handoff',
      expect.objectContaining({ handoff_notes: notes }),
    );
  });
});

describe('AI FAQ settings', () => {
  it('shows an empty state when there are no questions', () => {
    render(
      <AiFaqsForm
        faqs={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    expect(screen.getByText('Nenhuma pergunta cadastrada.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar pergunta' }));
    expect(screen.queryByText('Nenhuma pergunta cadastrada.')).toBeNull();
    expect(screen.getByLabelText('Pergunta')).toBeTruthy();
  });

  it('disables the FAQ switch until an answer is written', () => {
    render(
      <AiFaqsForm
        faqs={[faq()]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    const toggle = screen.getByRole('switch', {
      name: 'Ativar resposta: Qual é a garantia?',
    }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.parentElement?.getAttribute('title')).toBe(
      'Escreva a resposta para ligar',
    );
  });

  it('saves accented FAQ questions and answers', async () => {
    render(
      <AiFaqsForm
        faqs={[faq()]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );
    const question = 'Ação para amanhã é fácil?';
    const answer = 'Ação amanhã é simples.';

    fireEvent.change(document.getElementById('ai-faq-question-0')!, {
      target: { value: question },
    });
    fireEvent.change(document.getElementById('ai-faq-answer-0')!, {
      target: { value: answer },
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    expect(mocks.saveAiFaqs).toHaveBeenCalledWith([
      {
        id: faq().id,
        question,
        answer,
        // Writing the first answer turns the question on.
        enabled: true,
      },
    ]);
  });

  it('keeps a hand-set switch and shows a save bar while there are changes', () => {
    render(
      <AiFaqsForm
        faqs={[faq()]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();

    fireEvent.change(document.getElementById('ai-faq-answer-0')!, {
      target: { value: 'Sim.' },
    });
    const toggle = screen.getByRole('switch', { name: /Ativar resposta/ });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    fireEvent.change(document.getElementById('ai-faq-answer-0')!, {
      target: { value: 'Sim, temos.' },
    });

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Você tem alterações não salvas.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeTruthy();
  });
});
