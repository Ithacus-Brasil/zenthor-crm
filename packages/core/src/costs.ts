export type FixedCost = { amount: number; currency: 'BRL' | 'USD' };

export function crmCostSummary(input: {
  aiUsdToDate: number;
  fixed: FixedCost[];
  usdBrlRate: number;
  budgetUsd: number;
  daysInMonth: number;
  elapsedDays: number;
}): {
  fixedBrl: number;
  aiToDateBrl: number;
  aiProjectedUsd: number;
  toDateBrl: number;
  projectedBrl: number;
  budgetShare: number;
} {
  const fixedBrl = input.fixed.reduce(
    (total, cost) =>
      total +
      (cost.currency === 'USD' ? cost.amount * input.usdBrlRate : cost.amount),
    0,
  );
  const aiToDateBrl = input.aiUsdToDate * input.usdBrlRate;
  const aiProjectedUsd =
    input.elapsedDays === 0
      ? 0
      : (input.aiUsdToDate * input.daysInMonth) / input.elapsedDays;

  return {
    fixedBrl,
    aiToDateBrl,
    aiProjectedUsd,
    toDateBrl: fixedBrl + aiToDateBrl,
    projectedBrl: fixedBrl + aiProjectedUsd * input.usdBrlRate,
    budgetShare: input.aiUsdToDate / input.budgetUsd,
  };
}
