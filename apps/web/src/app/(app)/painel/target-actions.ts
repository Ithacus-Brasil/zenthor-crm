'use server';

import { parseBRL } from '@zenthor/core';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import { createClient } from '@/lib/supabase/server';

const targetSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
  salesTarget: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value <= 2_147_483_647),
  revenueTarget: z.string().transform((value, context) => {
    if (!value.trim()) return null;

    const parsed = parseBRL(value);
    if (parsed === null || parsed < 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: ptBR.dashboard.targetDialog.invalidRevenue,
      });
      return z.NEVER;
    }

    return parsed;
  }),
});

function formString(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

export type TargetActionResult = { error: string } | { ok: true };

export async function saveMonthlyTargetAction(
  formData: FormData,
): Promise<TargetActionResult> {
  const user = await getCurrentUser();
  if (!user.permissions.includes('targets.edit')) {
    return { error: ptBR.dashboard.targetDialog.saveError };
  }

  const parsed = targetSchema.safeParse({
    month: formString(formData, 'month'),
    salesTarget: formString(formData, 'salesTarget'),
    revenueTarget: formString(formData, 'revenueTarget'),
  });

  if (!parsed.success) {
    const invalidField = parsed.error.issues[0]?.path[0];
    return {
      error:
        invalidField === 'salesTarget'
          ? ptBR.dashboard.targetDialog.invalidSales
          : invalidField === 'revenueTarget'
            ? ptBR.dashboard.targetDialog.invalidRevenue
            : ptBR.dashboard.targetDialog.saveError,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('monthly_targets').upsert(
    {
      month: parsed.data.month,
      sales_target: parsed.data.salesTarget,
      revenue_target: parsed.data.revenueTarget,
      updated_by: user.id,
    },
    { onConflict: 'month' },
  );

  if (error) {
    return { error: ptBR.dashboard.targetDialog.saveError };
  }

  revalidatePath('/painel');
  return { ok: true };
}
