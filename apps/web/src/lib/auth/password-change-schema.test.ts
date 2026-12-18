import { describe, expect, it } from 'vitest';
import { ptBR } from '@/lib/i18n/pt-BR';
import { passwordChangeSchema } from './password-change-schema';

describe('passwordChangeSchema', () => {
  it('requires a password with at least eight characters', () => {
    expect(
      passwordChangeSchema.safeParse({
        newPassword: 'short',
        confirmPassword: 'short',
      }).success,
    ).toBe(false);
  });

  it('uses Portuguese messages when either field is missing', () => {
    const result = passwordChangeSchema.safeParse({});

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map(({ message }) => message)).toContain(
        ptBR.shell.passwordMinimum,
      );
      expect(result.error.issues.map(({ message }) => message)).toContain(
        ptBR.shell.confirmPasswordRequired,
      );
    }
  });

  it('requires the confirmation to match', () => {
    expect(
      passwordChangeSchema.safeParse({
        newPassword: 'new-password',
        confirmPassword: 'different-password',
      }).success,
    ).toBe(false);
  });

  it('accepts matching passwords with at least eight characters', () => {
    expect(
      passwordChangeSchema.safeParse({
        newPassword: 'new-password',
        confirmPassword: 'new-password',
      }).success,
    ).toBe(true);
  });
});
