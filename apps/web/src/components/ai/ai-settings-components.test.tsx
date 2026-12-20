// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiCitiesForm, AiQualificationForm } from './ai-basic-forms';
import { AiFaqsForm } from './ai-faqs-form';
import { AiHandoffForm } from './ai-handoff-form';
import { AiRulesForm } from './ai-rules-form';
import type {
  AiFaqRow,
  AiProfileRow,
  AiRuleRow,
  AiSettingsRow,
} from '@/lib/ai/data';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  saveAiFaqs: vi.fn(),
  saveAiRules: vi.fn(),
  setAiEnabled: vi.fn(),
  setRoundRobinPool: vi.fn(),
  updateAiSettings: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/app/(app)/ia/actions', () => ({
  saveAiFaqsAction: mocks.saveAiFaqs,
  saveAiRulesAction: mocks.saveAiRules,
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
  qualification_fields: [
    { key: 'name', enabled: true, required: true },
    { key: 'city', enabled: true, required: true },
    { key: 'model_interest', enabled: true, required: true },
    { key: 'payment_method', enabled: true, required: false },
    { key: 'purchase_timeframe', enabled: true, required: false },
    { key: 'usage', enabled: false, required: false },
  ],
  qualification_notes: '',
  visit_cities: ['Goiânia'],
  other_city_instructions: 'Enviar fotos e catálogo.',
} as unknown as AiSettingsRow;

function rule(
  id: string,
  kind: 'never' | 'conduct',
  text: string,
  systemKey: string | null = null,
): AiRuleRow {
  return {
    id,
    kind,
    text,
    enabled: true,
    system_key: systemKey,
    position: 1,
    created_at: '2026-12-14T08:00:00.000Z',
    updated_at: '2026-12-14T08:00:00.000Z',
  };
}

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
  mocks.saveAiRules.mockResolvedValue({ ok: true });
  mocks.setAiEnabled.mockResolvedValue({ ok: true });
  mocks.setRoundRobinPool.mockResolvedValue({ ok: true });
  mocks.updateAiSettings.mockResolvedValue({ ok: true });
});

describe('AI rules settings', () => {
  it('locks system rules without switches or delete controls', () => {
    render(
      <AiRulesForm
        rules={[
          rule(
            '11111111-1111-4111-8111-111111111111',
            'conduct',
            'Nunca oferecer modelo sem estoque.',
            'stock_only',
          ),
          rule(
            '22222222-2222-4222-8222-222222222222',
            'conduct',
            'Esperar alguns segundos antes de responder.',
            'typing_delay',
          ),
        ]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    expect(screen.getByText('Ligada ao estoque')).toBeTruthy();
    expect(screen.getByText('Sempre ligada')).toBeTruthy();
    expect(
      screen.queryByRole('switch', {
        name: 'Ativar regra: Nunca oferecer modelo sem estoque.',
      }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', {
        name: 'Excluir regra: Nunca oferecer modelo sem estoque.',
      }),
    ).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: 'Salvar alterações',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('adds, edits, deletes rules and saves the dirty state', async () => {
    const editable = rule(
      '33333333-3333-4333-8333-333333333333',
      'never',
      'Não oferecer financiamento.',
    );
    render(
      <AiRulesForm
        rules={[editable]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    expect(
      (
        screen.getByRole('button', {
          name: 'Salvar alterações',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar proibição' }),
    );
    const newRuleInput = screen.getByRole('textbox', {
      name: 'Adicionar proibição',
    });
    fireEvent.change(newRuleInput, {
      target: { value: 'Evitar prometer prazo.' },
    });
    fireEvent.keyDown(newRuleInput, { key: 'Enter' });

    fireEvent.click(
      screen.getByRole('button', { name: 'Não oferecer financiamento.' }),
    );
    const editInput = screen.getByRole('textbox', { name: 'Editar regra' });
    fireEvent.change(editInput, {
      target: { value: 'Não oferecer condições fora do padrão.' },
    });
    fireEvent.keyDown(editInput, { key: 'Enter' });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Excluir regra: Evitar prometer prazo.',
      }),
    );

    expect(
      screen.getByRole('button', {
        name: 'Não oferecer condições fora do padrão.',
      }),
    ).toBeTruthy();
    expect(screen.queryByText('Evitar prometer prazo.')).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: 'Salvar alterações',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      await Promise.resolve();
    });

    expect(mocks.saveAiRules).toHaveBeenCalledWith([
      {
        id: editable.id,
        kind: 'never',
        text: 'Não oferecer condições fora do padrão.',
        enabled: true,
      },
    ]);
  });

  it('saves a non-empty rule draft without requiring Enter', async () => {
    render(
      <AiRulesForm
        rules={[]}
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar proibição' }),
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Adicionar proibição' }),
      { target: { value: 'Evitar prometer prazo.' } },
    );

    const saveButton = screen.getByRole('button', {
      name: 'Salvar alterações',
    }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(saveButton);
      await Promise.resolve();
    });

    expect(mocks.saveAiRules).toHaveBeenCalledWith([
      {
        id: null,
        kind: 'never',
        text: 'Evitar prometer prazo.',
        enabled: true,
      },
    ]);
  });
});

describe('AI qualification settings', () => {
  it('keeps the first three qualification fields locked as required', () => {
    render(
      <AiQualificationForm
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    for (const name of ['Nome', 'Cidade', 'Modelo de interesse']) {
      expect(
        (
          screen.getByRole('switch', {
            name: `Perguntar: ${name}`,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    }
    expect(
      screen.getAllByText('Obrigatório para lead qualificado'),
    ).toHaveLength(3);
    expect(
      (screen.getAllByRole('checkbox')[0] as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe('AI cities settings', () => {
  it('deduplicates city chips without case or accent differences', () => {
    render(
      <AiCitiesForm
        settings={settings}
        updatedLabel="Última alteração: Ana, hoje às 08:20"
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Cidades atendidas' });
    fireEvent.change(input, { target: { value: 'GOIANIA' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    const cityList = screen.getByRole('list', { name: 'Cidades atendidas' });
    expect(cityList.querySelectorAll('li')).toHaveLength(1);

    fireEvent.change(input, { target: { value: 'Anápolis' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(cityList.querySelectorAll('li')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remover Anápolis' }));
    expect(cityList.querySelectorAll('li')).toHaveLength(1);
  });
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
});

describe('AI FAQ settings', () => {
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
});
