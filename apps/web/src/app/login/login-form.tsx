'use client';

import { useActionState, useEffect, useRef } from 'react';
import { CircleAlert } from 'lucide-react';
import { BrandSymbol } from '@/components/app/brand-symbol';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { loginAction, type LoginActionState } from './actions';

type LoginFormProps = {
  nextPath: string;
  showInactiveError: boolean;
};

const initialState: LoginActionState = { error: null, email: '' };

export function LoginForm({ nextPath, showInactiveError }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState,
  );
  const passwordRef = useRef<HTMLInputElement>(null);
  const invalidCredentials = state.error === 'invalid';
  const errorMessage =
    state.error === 'inactive' || showInactiveError
      ? 'Seu usuário está desativado. Fale com o administrador.'
      : state.error === 'invalid'
        ? 'E-mail ou senha inválidos.'
        : null;

  useEffect(() => {
    if (!state.error || !passwordRef.current) return;

    passwordRef.current.value = '';
    passwordRef.current.focus();
  }, [state]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-fundo p-6">
      <Card className="w-full max-w-100">
        <CardHeader className="items-center text-center">
          <div className="mb-2">
            <BrandSymbol height={53} variant="color" width={56} />
          </div>
          <CardTitle className="text-page-title">Entrar</CardTitle>
          <CardDescription className="text-page-subtitle">
            Acesse o Zenthor CRM com seu e-mail e senha.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="flex flex-col gap-5">
            <input type="hidden" name="next" value={nextPath} />
            <Field label="E-mail" required>
              <Input
                aria-describedby={
                  invalidCredentials ? 'login-error' : undefined
                }
                aria-invalid={invalidCredentials ? true : undefined}
                autoComplete="email"
                id="email"
                name="email"
                defaultValue={state.email}
                type="email"
              />
            </Field>
            <Field label="Senha" required>
              <PasswordInput
                aria-describedby={
                  invalidCredentials ? 'login-error' : undefined
                }
                aria-invalid={invalidCredentials ? true : undefined}
                autoComplete="current-password"
                id="password"
                name="password"
                ref={passwordRef}
              />
            </Field>
            {errorMessage ? (
              <div
                className="flex items-center gap-2 rounded-control border border-alerta-borda bg-alerta-fundo px-3 py-2 text-body text-alerta"
                id="login-error"
                role="alert"
              >
                <CircleAlert
                  aria-hidden="true"
                  className="shrink-0"
                  size={16}
                />
                {errorMessage}
              </div>
            ) : null}
            <Button
              className="w-full"
              loading={isPending}
              size="lg"
              type="submit"
              variant="primary"
            >
              Entrar
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
