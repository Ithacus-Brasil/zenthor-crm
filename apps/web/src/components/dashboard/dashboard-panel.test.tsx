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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardMetrics } from '@/lib/dashboard/data';
import { DashboardPanel } from './dashboard-panel';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), refresh: vi.fn() },
  saveMonthlyTargetAction: vi.fn(),
}));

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
      active_conversations: 16,
      visits: 18,
      sales: 5,
    },
    {
      user_id: '00000000-0000-4000-8000-000000000302',
      name: 'Luís Maurício',
      leads: 52,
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

function dashboardData(overrides: Partial<DashboardMetrics> = {}) {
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
    lostStageId: '00000000-0000-4000-8000-000000000401',
  } satisfies ComponentProps<typeof DashboardPanel>['data'];
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveMonthlyTargetAction.mockResolvedValue({ ok: true });
});

afterEach(() => cleanup());

describe('DashboardPanel', () => {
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
