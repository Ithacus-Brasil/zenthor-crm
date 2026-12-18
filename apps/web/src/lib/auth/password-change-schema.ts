import { z } from 'zod';
import { ptBR } from '@/lib/i18n/pt-BR';

const requiredString = (message: string) =>
  z.custom<string>((value): value is string => typeof value === 'string', {
    message,
  });

export const passwordChangeSchema = z
  .object({
    newPassword: requiredString(ptBR.shell.passwordMinimum).pipe(
      z.string().min(8, { message: ptBR.shell.passwordMinimum }),
    ),
    confirmPassword: requiredString(ptBR.shell.confirmPasswordRequired).pipe(
      z.string().min(1, { message: ptBR.shell.confirmPasswordRequired }),
    ),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: ptBR.shell.passwordMismatch,
  });
