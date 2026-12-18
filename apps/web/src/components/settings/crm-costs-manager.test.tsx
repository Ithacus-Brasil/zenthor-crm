// @vitest-environment jsdom

import { cleanup, render, screen } from '@/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  onSubmit: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@/components/forms/use-form-action', () => ({
  useFormAction: () => [null, mocks.onSubmit, false],
}));

vi.mock('@/app/(app)/ajustes/costs-actions', () => ({
  createFixedCostAction: vi.fn(),
  deleteFixedCostAction: vi.fn(),
  saveCostSettingsAction: vi.fn(),
  updateFixedCostAction: vi.fn(),
}));

import { ptBR } from '@/lib/i18n/pt-BR';
import { CrmCostsManager } from './crm-costs-manager';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CrmCostsManager', () => {
  it('shows the saved exchange rate with up to four decimal places', () => {
    render(
      <CrmCostsManager
        fixedCosts={[]}
        settings={{ usd_brl_rate: 5.4321, ai_budget_usd: 30 }}
      />,
    );

    expect(
      screen.getByLabelText(ptBR.settings.costs.usdBrlRate),
    ).toHaveProperty('value', '5,4321');
    expect(screen.getByLabelText(ptBR.settings.costs.aiBudget)).toHaveProperty(
      'value',
      '30,00',
    );
    expect(
      screen.getByText(ptBR.settings.costs.closedMonthsNotice),
    ).toBeTruthy();
  });
});
