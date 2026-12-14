import { parseBRL } from '@zenthor/core';
import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

function localizedAmount(message: string) {
  return z
    .string()
    .trim()
    .refine((value) => parseBRL(value) !== null, message)
    .transform((value) => parseBRL(value) ?? 0);
}

export const costSettingsFormSchema = z.object({
  usd_brl_rate: localizedAmount(ptBR.settings.costs.invalidRate).refine(
    (value) => value > 0 && value <= 100,
    ptBR.settings.costs.invalidRate,
  ),
  ai_budget_usd: localizedAmount(ptBR.settings.costs.invalidBudget).refine(
    (value) => value > 0 && value <= 100_000,
    ptBR.settings.costs.invalidBudget,
  ),
});

export const fixedCostFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, ptBR.settings.costs.invalidName)
    .max(80, ptBR.settings.costs.invalidName),
  amount: localizedAmount(ptBR.settings.costs.invalidAmount)
    .refine((value) => value >= 0, ptBR.settings.costs.invalidAmount)
    .refine(
      (value) => value <= 9_999_999_999.99,
      ptBR.settings.costs.invalidAmount,
    ),
  currency: z.enum(['BRL', 'USD'], {
    error: ptBR.settings.costs.invalidCurrency,
  }),
});

export const fixedCostIdSchema = z.string().uuid(ptBR.settings.costs.invalidId);
