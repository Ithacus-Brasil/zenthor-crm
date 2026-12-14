import { describe, expect, it } from 'vitest';
import { crmCostSummary } from '../src/costs.js';

describe('crmCostSummary', () => {
  it('calculates the design case with mixed fixed costs', () => {
    const summary = crmCostSummary({
      aiUsdToDate: 5.69,
      fixed: [
        { amount: 79.99, currency: 'BRL' },
        { amount: 25, currency: 'USD' },
      ],
      usdBrlRate: 5.4,
      budgetUsd: 30,
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(summary.fixedBrl).toBeCloseTo(214.99);
    expect(summary.aiToDateBrl).toBeCloseTo(30.726);
    expect(summary.toDateBrl).toBeCloseTo(245.716);
    expect(summary.aiProjectedUsd).toBeCloseTo((5.69 * 31) / 12);
    expect(summary.projectedBrl).toBeCloseTo(
      214.99 + ((5.69 * 31) / 12) * 5.4,
    );
  });

  it('projects the closed total for a past month', () => {
    const summary = crmCostSummary({
      aiUsdToDate: 5,
      fixed: [{ amount: 20, currency: 'USD' }],
      usdBrlRate: 5.4,
      budgetUsd: 30,
      daysInMonth: 30,
      elapsedDays: 30,
    });

    expect(summary.projectedBrl).toBe(summary.toDateBrl);
  });

  it('projects no AI spend when no days have elapsed', () => {
    const summary = crmCostSummary({
      aiUsdToDate: 5,
      fixed: [{ amount: 79.99, currency: 'BRL' }],
      usdBrlRate: 5.4,
      budgetUsd: 30,
      daysInMonth: 31,
      elapsedDays: 0,
    });

    expect(summary.aiProjectedUsd).toBe(0);
    expect(summary.projectedBrl).toBe(summary.fixedBrl);
  });

  it('converts USD fixed costs and keeps BRL costs unchanged', () => {
    const summary = crmCostSummary({
      aiUsdToDate: 0,
      fixed: [
        { amount: 80, currency: 'BRL' },
        { amount: 10, currency: 'USD' },
      ],
      usdBrlRate: 5.4,
      budgetUsd: 30,
      daysInMonth: 30,
      elapsedDays: 0,
    });

    expect(summary.fixedBrl).toBeCloseTo(134);
    expect(summary.toDateBrl).toBeCloseTo(134);
  });

  it('reports budget shares at or above the alert threshold', () => {
    const summary = crmCostSummary({
      aiUsdToDate: 24,
      fixed: [],
      usdBrlRate: 5.4,
      budgetUsd: 30,
      daysInMonth: 31,
      elapsedDays: 20,
    });

    expect(summary.budgetShare).toBeGreaterThanOrEqual(0.8);
  });
});
