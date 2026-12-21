// @vitest-environment jsdom

import type { ComponentProps } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ptBR } from '@/lib/i18n/pt-BR';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmCostsSummary, DashboardMetrics } from '@/lib/dashboard/data';
import { DashboardPanel } from './dashboard-panel';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn() },
  saveMonthlyTargetAction: vi.fn(),
}));

Object.defineProperty(Element.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
});

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
}));
vi.mock('@/app/(app)/painel/target-actions', () => ({
  saveMonthlyTargetAction: mocks.saveMonthlyTargetAction,
}));

const metrics: DashboardMetrics = {
  range: { from: '2026-12-01', to: '2026-12-31' },
  scoped: false,
  leads: { count: 186, previous_count: 166 },
  qualification: { leads: 186, qualified: 64 },
  leads_by_source: [
    {
      source_type: 'nets',
      source_detail_id: '00000000-0000-4000-8000-000000000101',
      label: 'Anúncio no Instagram',
      count: 78,
    },
    {
      source_type: 'seeds',
      source_detail_id: '00000000-0000-4000-8000-000000000102',
      label: 'Indicação de cliente',
      count: 29,
    },
  ],
  first_response: { count: 10, median_seconds: 240, avg_seconds: 540 },
  qualified_response: { answered: 10, pending: 5, avg_seconds: 1800 },
  funnel: {
    leads: 186,
    qualified: 64,
    visit_scheduled: 41,
    attended: 9,
    won: 9,
  },
  visits: { scheduled: 41, attended: 9, no_show: 3 },
  sales: { count: 9, revenue: 26990 },
  target: { sales_target: 30, revenue_target: null },
  visit_to_sale: {
    attended: 41,
    won: 9,
    last_90_days: { attended: 97, won: 30 },
  },
  forecast_base: {
    current: { leads: 186, visits: 41, negotiations: 14, sales: 9 },
    last_90_days: { leads: 600, visits: 97, negotiations: 43, sales: 30 },
  },
  losses_by_reason: [
    {
      lost_reason_id: '00000000-0000-4000-8000-000000000201',
      label: 'Preço',
      count: 14,
    },
    {
      lost_reason_id: '00000000-0000-4000-8000-000000000202',
      label: 'Parou de responder',
      count: 11,
    },
  ],
  losses_by_model: [],
  sellers: [
    {
      user_id: '00000000-0000-4000-8000-000000000301',
      name: 'Eduardo Ferreira',
      leads: 64,
      qualified: 32,
      reached_qualified: 32,
      response_avg_seconds: 1800,
      response_answered: 5,
      active_conversations: 16,
      visits: 18,
      sales: 5,
    },
    {
      user_id: '00000000-0000-4000-8000-000000000302',
      name: 'Luís Maurício',
      leads: 52,
      qualified: 24,
      reached_qualified: 18,
      response_avg_seconds: 240,
      response_answered: 3,
      active_conversations: 12,
      visits: 15,
      sales: 4,
    },
  ],
  ai: {
    handled: 186,
    handed_off: 80,
    qualified: 72,
    visits: 17,
    median_seconds_to_handoff: 360,
  },
};

function dashboardData(
  overrides: Partial<DashboardMetrics> = {},
  options: { hasDemoData?: boolean; includeDemo?: boolean } = {},
) {
  const currentMetrics = { ...metrics, ...overrides };

  return {
    period: 'mes' as const,
    month: '2026-12',
    months: [
      { value: '2026-12', label: 'Dezembro de 2026' },
      { value: '2026-11', label: 'Novembro de 2026' },
    ],
    range: { from: '2026-12-01', to: '2026-12-31' },
    monthRange: { from: '2026-12-01', to: '2026-12-31' },
    forecastTiming: { daysInMonth: 31, elapsedDays: 12 },
    currentMonth: '2026-12',
    metrics: currentMetrics,
    forecastMetrics: currentMetrics,
    canManageCosts: false,
    costs: null,
    hasDemoData: options.hasDemoData ?? false,
    includeDemo: options.includeDemo ?? true,
    lostStageId: '00000000-0000-4000-8000-000000000401',
  } satisfies ComponentProps<typeof DashboardPanel>['data'];
}

function costsSummary(
  overrides: Partial<CrmCostsSummary> = {},
): CrmCostsSummary {
  const base: CrmCostsSummary = {
    month: '2026-12-01',
    frozen: false,
    usd_brl_rate: 5.4,
    ai_budget_usd: 30,
    ai: {
      reply: { cost_usd: 4.82, conversations: 143 },
      transcription: { cost_usd: 0.87, minutes: 290 },
      test: { cost_usd: 0 },
      total_usd: 5.69,
      unpriced_calls: 0,
    },
    fixed: [
      {
        id: '00000000-0000-4000-8000-000000000501',
        name: 'Servidor (VPS)',
        amount: 79.99,
        currency: 'BRL',
      },
      {
        id: '00000000-0000-4000-8000-000000000502',
        name: 'Banco de dados (Supabase)',
        amount: 25,
        currency: 'USD',
      },
    ],
  };

  return {
    ...base,
    ...overrides,
    ai: { ...base.ai, ...overrides.ai },
    fixed: overrides.fixed ?? base.fixed,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveMonthlyTargetAction.mockResolvedValue({ ok: true });
});

afterEach(() => cleanup());

describe('DashboardPanel', () => {
  it('uses qualified leads as the seller conversion denominator', () => {
    const data = dashboardData({
      sellers: [
        {
          ...metrics.sellers[0]!,
          leads: 10,
          qualified: 2,
          sales: 1,
        },
      ],
    });

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const sellerRow = screen.getByRole('row', { name: /Eduardo Ferreira/ });
    expect(within(sellerRow).getByText('50%')).toBeTruthy();
  });

  it('renders qualification and qualified-response KPIs and seller columns', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    const qualificationCard = screen
      .getByText('Taxa de qualificação')
      .closest('[data-slot="kpi-card"]');
    expect(qualificationCard).not.toBeNull();
    expect(
      within(qualificationCard as HTMLElement).getByText('34%'),
    ).toBeTruthy();
    expect(
      within(qualificationCard as HTMLElement).getByText('64 de 186 leads'),
    ).toBeTruthy();

    const responseCard = screen
      .getByText('Tempo de resposta')
      .closest('[data-slot="kpi-card"]');
    expect(responseCard).not.toBeNull();
    expect(
      within(responseCard as HTMLElement).getByText('30 min'),
    ).toBeTruthy();
    expect(
      within(responseCard as HTMLElement).getByText(
        '10 respondidos · 5 aguardando',
      ),
    ).toBeTruthy();

    const sellerRow = screen.getByRole('row', { name: /Eduardo Ferreira/ });
    const sellerCells = within(sellerRow).getAllByRole('cell');
    expect(sellerCells[2]?.textContent).toBe('50%');
    expect(sellerCells[3]?.textContent).toBe('30 min');

    const aiRow = screen.getByRole('row', { name: /IA Z-Thor/ });
    const aiCells = within(aiRow).getAllByRole('cell');
    expect(aiCells[2]?.textContent).toBe('—');
    expect(aiCells[3]?.textContent).toBe('—');
  });

  it('shows an unavailable value when no qualified-response average exists', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({
          qualified_response: { answered: 0, pending: 2, avg_seconds: null },
        })}
      />,
    );

    const responseCard = screen
      .getByText('Tempo de resposta')
      .closest('[data-slot="kpi-card"]');
    expect(responseCard).not.toBeNull();
    expect(within(responseCard as HTMLElement).getByText('—')).toBeTruthy();
    expect(
      within(responseCard as HTMLElement).getByText(
        '0 respondidos · 2 aguardando',
      ),
    ).toBeTruthy();
  });

  it('renders KPI values, the forecast, and source and seller summaries', () => {
    render(
      <DashboardPanel
        canEditTarget
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    const leadsCard = screen
      .getByText('Leads novos')
      .closest('[data-slot="kpi-card"]');
    expect(leadsCard).not.toBeNull();
    expect(within(leadsCard as HTMLElement).getByText('186')).toBeTruthy();
    expect(
      within(leadsCard as HTMLElement).getByText('+12% em relação a novembro'),
    ).toBeTruthy();
    expect(screen.getByText('Meta: 30 vendas')).toBeTruthy();
    expect(screen.getByText('22% dos leads viraram visita')).toBeTruthy();
    expect(screen.getByText('Meta de 30 vendas · faltam 19 dias')).toBeTruthy();
    expect(
      screen.getByText(
        'No ritmo atual, dezembro fecha com cerca de 23 vendas. Para chegar a 30, o funil precisa de uns 22 leads novos por dia até o fim do mês.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Anúncio no Instagram')).toBeTruthy();
    expect(screen.getByText('Rede')).toBeTruthy();
    expect(screen.getByText('IA Z-Thor (pré-vendas)')).toBeTruthy();
    expect(
      screen.getByText(/Primeira resposta: mediana 4 min · média 9 min/),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Custos do CRM' })).toBeNull();
  });

  it('shows the demo toggle only when data exists and preserves the URL filter', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    expect(
      screen.queryByRole('switch', { name: ptBR.dashboard.includeDemo }),
    ).toBeNull();

    rerender(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({}, { hasDemoData: true })}
      />,
    );

    const toggle = screen.getByRole('switch', {
      name: ptBR.dashboard.includeDemo,
    });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    await user.click(toggle);
    expect(mocks.router.push).toHaveBeenLastCalledWith(
      '/painel?periodo=mes&mes=2026-12&demo=0',
    );

    rerender(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({}, { hasDemoData: true, includeDemo: false })}
      />,
    );

    await user.click(
      screen.getByRole('radio', { name: ptBR.dashboard.periods.week }),
    );
    expect(mocks.router.push).toHaveBeenLastCalledWith(
      '/painel?periodo=semana&mes=2026-12&demo=0',
    );

    await user.click(
      screen.getByRole('combobox', { name: ptBR.dashboard.monthSelect }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Novembro de 2026' }),
    );
    expect(mocks.router.push).toHaveBeenLastCalledWith(
      '/painel?periodo=mes&mes=2026-11&demo=0',
    );
  });

  it('tags the header only while demo data is included', () => {
    const { rerender } = render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    expect(screen.queryByText(ptBR.dashboard.demoTag)).toBeNull();

    rerender(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({}, { hasDemoData: true })}
      />,
    );
    expect(screen.getByText(ptBR.dashboard.demoTag)).toBeTruthy();

    rerender(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({}, { hasDemoData: true, includeDemo: false })}
      />,
    );
    expect(screen.queryByText(ptBR.dashboard.demoTag)).toBeNull();
  });

  it('links the loss reasons card to the recovery list', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    expect(
      screen
        .getByRole('link', { name: ptBR.dashboard.losses.openRecovery })
        .getAttribute('href'),
    ).toBe('/contatos?etapa=00000000-0000-4000-8000-000000000401');
  });

  it('renders the admin CRM costs card with design-case values', () => {
    const data = {
      ...dashboardData(),
      canManageCosts: true,
      costs: costsSummary(),
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const costTitle = screen.getByRole('heading', { name: 'Custos do CRM' });
    expect(costTitle.className).toContain('text-size-card-subtitle');
    expect(screen.getByText('Só admin')).toBeTruthy();
    const costValue = screen.getByText(/≈ R\$\s*294/);
    expect(costValue.className).toContain('text-size-cost-total');
    const periodLine = screen.getByText(
      /Previsto para dezembro\. Até agora: ≈ R\$\s*246/,
    );
    expect(periodLine.className).toContain('text-meta');
    const aiSection = screen.getByRole('region', {
      name: 'IA (OPENAI) · VARIA COM O USO',
    });
    const aiHeading = within(aiSection).getByText(
      'IA (OPENAI) · VARIA COM O USO',
    );
    expect(aiHeading.className).toContain('text-meta');
    expect(aiHeading.className).toContain('uppercase');
    const replyRow = screen.getByText('Respostas da IA · 143 conversas')
      .parentElement as HTMLElement;
    expect(replyRow.className).toContain('text-size-label');
    expect(screen.getByText('Respostas da IA · 143 conversas')).toBeTruthy();
    expect(screen.getByText('Transcrição de áudios · 290 min')).toBeTruthy();
    expect(within(replyRow).getByText(/US\$\s*4,82/).className).toContain(
      'font-semibold',
    );
    expect(screen.getByText('Custo médio por conversa')).toBeTruthy();
    expect(screen.getByText(/US\$\s*5,69 de 30 \(19%\)/)).toBeTruthy();
    expect(screen.getByText('FIXOS')).toBeTruthy();
    expect(screen.getByText('Servidor (VPS)')).toBeTruthy();
    expect(screen.getByText('Banco de dados (Supabase)')).toBeTruthy();
    expect(screen.queryByText('Testes da IA')).toBeNull();
  });

  it('shows a closed total for past-month CRM costs with a snapshot', () => {
    const data = {
      ...dashboardData(),
      month: '2026-11',
      currentMonth: '2026-12',
      forecastTiming: { daysInMonth: 30, elapsedDays: 30 },
      canManageCosts: true,
      costs: costsSummary({ month: '2026-11-01', frozen: true }),
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    expect(screen.getByText('Valores do fechamento de novembro')).toBeTruthy();
    expect(screen.queryByText(/Previsto para novembro/)).toBeNull();
  });

  it('uses live values for past-month CRM costs without a snapshot', () => {
    const data = {
      ...dashboardData(),
      month: '2026-11',
      currentMonth: '2026-12',
      forecastTiming: { daysInMonth: 30, elapsedDays: 30 },
      canManageCosts: true,
      costs: costsSummary({ month: '2026-11-01', frozen: false }),
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    expect(screen.getByText('Total de novembro')).toBeTruthy();
    expect(screen.queryByText('Valores do fechamento de novembro')).toBeNull();
  });

  it('uses the warning token for an 80 percent monthly budget bar', () => {
    const data = {
      ...dashboardData(),
      canManageCosts: true,
      costs: costsSummary({
        ai: {
          reply: { cost_usd: 20, conversations: 10 },
          transcription: { cost_usd: 4, minutes: 0 },
          test: { cost_usd: 0 },
          total_usd: 24,
          unpriced_calls: 0,
        },
        fixed: [],
      }),
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const bar = screen.getByRole('progressbar', {
      name: 'Limite mensal da OpenAI',
    });
    expect(bar.getAttribute('aria-valuenow')).toBe('80');
    expect(bar.className).toContain('[&>div]:bg-atencao');
  });

  it('links to Ajustes when there are no fixed costs', () => {
    const data = {
      ...dashboardData(),
      canManageCosts: true,
      costs: costsSummary({ fixed: [] }),
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const manageLink = screen.getByRole('link', {
      name: 'Cadastre em Ajustes › Custos',
    });
    expect(manageLink.parentElement?.textContent).toContain(
      'Nenhum custo fixo',
    );
    expect(manageLink.getAttribute('href')).toBe('/ajustes/custos');
  });

  it('shows current revenue and its target in the monthly sales KPI', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({
          sales: { count: 7, revenue: 48_000 },
          target: { sales_target: 15, revenue_target: 150_000 },
        })}
      />,
    );

    const salesCard = screen
      .getByText('Vendas no mês')
      .closest('[data-slot="kpi-card"]');
    expect(
      within(salesCard as HTMLElement).getByText(
        /Meta: 15 vendas · R\$\s48\.000,00 de R\$\s150\.000,00/,
      ),
    ).toBeTruthy();
  });

  it('shows forecasts when lead history exists but visit and negotiation history does not', () => {
    const data = {
      ...dashboardData(),
      forecastMetrics: {
        ...metrics,
        target: { sales_target: 30, revenue_target: null },
        forecast_base: {
          current: {
            leads: 186,
            visits: 41,
            negotiations: 14,
            sales: 9,
          },
          last_90_days: {
            leads: 61,
            visits: 0,
            negotiations: 0,
            sales: 5,
          },
        },
      },
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const forecastCard = screen
      .getByRole('heading', { name: 'Previsão pelo funil reverso' })
      .closest('[data-slot="card"]');
    const visitsRow = within(forecastCard as HTMLElement).getByText(
      'Visitas',
    ).parentElement;
    const negotiationsRow = within(forecastCard as HTMLElement).getByText(
      'Negociações',
    ).parentElement;
    expect(within(visitsRow as HTMLElement).getByText('41 de —')).toBeTruthy();
    expect(
      within(negotiationsRow as HTMLElement).getByText('14 de —'),
    ).toBeTruthy();
    expect(
      screen.getByText(/No ritmo atual, dezembro fecha com cerca de 23 vendas/),
    ).toBeTruthy();
    expect(
      within(visitsRow as HTMLElement).queryByText(/viram venda/),
    ).toBeNull();
    expect(
      within(negotiationsRow as HTMLElement).queryByText(/viram venda/),
    ).toBeNull();
  });

  it('renders a single negative sign and computes scheduled share from its funnel cohort', () => {
    const data = {
      ...dashboardData({
        leads: { count: 2, previous_count: 61 },
        funnel: { ...metrics.funnel, leads: 8, visit_scheduled: 3 },
      }),
      period: 'semana' as const,
    };

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    const leadsCard = screen
      .getByText('Leads novos')
      .closest('[data-slot="kpi-card"]');
    const visitsCard = screen
      .getByText('Visitas agendadas')
      .closest('[data-slot="kpi-card"]');
    expect(
      within(leadsCard as HTMLElement).getByText(
        '−97% em relação à semana anterior',
      ),
    ).toBeTruthy();
    expect(within(visitsCard as HTMLElement).getByText('41')).toBeTruthy();
    expect(
      within(visitsCard as HTMLElement).getByText(
        '38% dos leads viraram visita',
      ),
    ).toBeTruthy();
  });

  it('hides scheduled share when the funnel cohort has no leads', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({
          funnel: { ...metrics.funnel, leads: 0, visit_scheduled: 3 },
        })}
      />,
    );

    expect(screen.queryByText(/dos leads viraram visita/)).toBeNull();
  });

  it('labels typed origins without details separately from missing origins', () => {
    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData({
          leads_by_source: [
            {
              source_type: 'nets',
              source_detail_id: null,
              label: null,
              count: 4,
            },
            {
              source_type: null,
              source_detail_id: null,
              label: null,
              count: 2,
            },
          ],
        })}
      />,
    );

    const undetailed = screen.getByText('Origem não detalhada');
    expect(
      within(undetailed.parentElement as HTMLElement).getByText('Rede'),
    ).toBeTruthy();

    const absent = screen.getByText('Sem origem');
    expect(
      within(absent.parentElement as HTMLElement).queryByText(
        /^(Semente|Rede|Lança)$/,
      ),
    ).toBeNull();
  });

  it('shows only the scoped seller and hides the AI row', () => {
    const data = dashboardData({
      scoped: true,
      ai: null,
    });

    render(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={data}
      />,
    );

    expect(screen.getByText('Eduardo Ferreira')).toBeTruthy();
    expect(screen.queryByText('Luís Maurício')).toBeNull();
    expect(screen.queryByText('IA Z-Thor (pré-vendas)')).toBeNull();
  });

  it('shows the no-target action only to users with target permission', () => {
    const noTargetData = dashboardData({
      target: { sales_target: null, revenue_target: null },
    });
    const { rerender } = render(
      <DashboardPanel
        canEditTarget
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={noTargetData}
      />,
    );

    expect(
      screen.getByText('Defina a meta de vendas do mês para ver a previsão.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Definir meta' })).toBeTruthy();

    rerender(
      <DashboardPanel
        canEditTarget={false}
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={noTargetData}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Definir meta' })).toBeNull();
  });

  it('opens the target editor with validated sales and revenue fields', async () => {
    render(
      <DashboardPanel
        canEditTarget
        currentUserId="00000000-0000-4000-8000-000000000301"
        data={dashboardData()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Editar meta' }));

    const salesTarget = await screen.findByRole('spinbutton', {
      name: 'Meta de vendas',
    });
    expect(salesTarget.hasAttribute('required')).toBe(true);
    expect(salesTarget.getAttribute('min')).toBe('0');
    expect(salesTarget.getAttribute('step')).toBe('1');
    expect(
      screen
        .getByRole('textbox', { name: 'Meta de faturamento (R$)' })
        .hasAttribute('required'),
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await waitFor(() => {
      expect(mocks.saveMonthlyTargetAction).toHaveBeenCalledTimes(1);
    });

    const formData = mocks.saveMonthlyTargetAction.mock
      .calls[0]?.[0] as FormData;
    expect(formData.get('month')).toBe('2026-12-01');
  });
});
