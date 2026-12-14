export type FunnelCounts = {
  leads: number;
  visits: number;
  negotiations: number;
  sales: number;
};

export type ForecastStep = {
  key: keyof FunnelCounts;
  current: number;
  required: number | null;
  rateToSale: number | null;
};

export function reverseFunnelForecast(input: {
  target: number | null;
  current: FunnelCounts;
  base: FunnelCounts;
  daysInMonth: number;
  elapsedDays: number;
}): {
  steps: ForecastStep[];
  projectedSales: number | null;
  remainingDays: number;
  leadsPerDayNeeded: number | null;
} {
  const steps: ForecastStep[] = (
    ['leads', 'visits', 'negotiations'] as const
  ).map((key) => {
    const rateToSale =
      input.base[key] > 0 ? input.base.sales / input.base[key] : null;

    return {
      key,
      current: input.current[key],
      required:
        input.target !== null && rateToSale !== null && rateToSale > 0
          ? Math.ceil(input.target / rateToSale)
          : null,
      rateToSale,
    };
  });

  steps.push({
    key: 'sales',
    current: input.current.sales,
    required: input.target,
    rateToSale: null,
  });

  const remainingDays = input.daysInMonth - input.elapsedDays;
  const leadRate = steps[0]?.rateToSale ?? null;

  return {
    steps,
    projectedSales:
      input.elapsedDays === 0
        ? null
        : Math.round(
            (input.current.sales * input.daysInMonth) / input.elapsedDays,
          ),
    remainingDays,
    leadsPerDayNeeded:
      input.target === null || leadRate === null || remainingDays === 0
        ? null
        : Math.round(
            Math.max(input.target - input.current.sales, 0) /
              leadRate /
              remainingDays,
          ),
  };
}
