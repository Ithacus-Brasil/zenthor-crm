import { describe, expect, it } from 'vitest';
import { reverseFunnelForecast } from '../src/forecast.js';

describe('reverseFunnelForecast', () => {
  const current = {
    leads: 186,
    visits: 41,
    negotiations: 14,
    sales: 9,
  };
  const base = {
    leads: 600,
    visits: 97,
    negotiations: 43,
    sales: 30,
  };

  it('reverses the 90-day funnel rates into the monthly target', () => {
    const forecast = reverseFunnelForecast({
      target: 30,
      current,
      base,
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(
      forecast.steps.map(({ key, current: value, required }) => ({
        key,
        current: value,
        required,
      })),
    ).toEqual([
      { key: 'leads', current: 186, required: 600 },
      { key: 'visits', current: 41, required: 97 },
      { key: 'negotiations', current: 14, required: 43 },
      { key: 'sales', current: 9, required: 30 },
    ]);
    expect(forecast.steps[0]?.rateToSale).toBe(0.05);
    expect(forecast.steps[1]?.rateToSale).toBeCloseTo(0.31, 2);
    expect(forecast.steps[2]?.rateToSale).toBeCloseTo(0.7, 2);
    expect(forecast.steps[3]?.rateToSale).toBeNull();
    expect(forecast.projectedSales).toBe(23);
    expect(forecast.remainingDays).toBe(19);
    expect(forecast.leadsPerDayNeeded).toBe(22);
  });

  it('uses integer ratios for a 61-lead, 5-sale base', () => {
    const forecast = reverseFunnelForecast({
      target: 5,
      current: { leads: 0, visits: 0, negotiations: 0, sales: 0 },
      base: { leads: 61, visits: 0, negotiations: 0, sales: 5 },
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(forecast.steps[0]?.required).toBe(61);
    expect(forecast.steps[0]?.rateToSale).toBeCloseTo(5 / 61);
    expect(forecast.leadsPerDayNeeded).toBe(3);
  });

  it('keeps required values and pace unset without a target', () => {
    const forecast = reverseFunnelForecast({
      target: null,
      current,
      base,
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(forecast.steps.map(({ required }) => required)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(forecast.leadsPerDayNeeded).toBeNull();
  });

  it('keeps rates and required values unset when the 90-day base is empty', () => {
    const forecast = reverseFunnelForecast({
      target: 30,
      current,
      base: { leads: 0, visits: 0, negotiations: 0, sales: 0 },
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(forecast.steps).toEqual([
      { key: 'leads', current: 186, required: null, rateToSale: null },
      { key: 'visits', current: 41, required: null, rateToSale: null },
      {
        key: 'negotiations',
        current: 14,
        required: null,
        rateToSale: null,
      },
      { key: 'sales', current: 9, required: 30, rateToSale: null },
    ]);
    expect(forecast.leadsPerDayNeeded).toBeNull();
  });

  it('does not project sales in a future month', () => {
    const forecast = reverseFunnelForecast({
      target: 30,
      current,
      base,
      daysInMonth: 31,
      elapsedDays: 0,
    });

    expect(forecast.projectedSales).toBeNull();
    expect(forecast.remainingDays).toBe(31);
  });

  it('needs no additional leads per day after the target is reached', () => {
    const forecast = reverseFunnelForecast({
      target: 30,
      current: { ...current, sales: 30 },
      base,
      daysInMonth: 31,
      elapsedDays: 12,
    });

    expect(forecast.leadsPerDayNeeded).toBe(0);
  });
});
