'use client';

import { useActionState } from 'react';
import { BrandSymbol } from '@/components/app/brand-symbol';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  const errorMessage =
    state.error === 'inactive' || showInactiveError
      ? 'Seu usuário está desativado. Fale com o administrador.'
      : state.error === 'invalid'
        ? 'E-mail ou senha inválidos.'
        : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-fundo p-6">
      <Card className="w-full max-w-[400px] rounded-card border border-fio bg-branco shadow-none">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-control bg-marinho">
            <BrandSymbol size={32} />
          </div>
          <CardTitle className="text-page-title">Entrar</CardTitle>
          <CardDescription className="text-[13px] text-texto2">
            Acesse o Zenthor CRM com seu e-mail e senha.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="flex flex-col gap-5">
            <input type="hidden" name="next" value={nextPath} />
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                autoComplete="email"
                id="email"
                name="email"
                defaultValue={state.email}
                required
                type="email"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                autoComplete="current-password"
                id="password"
                name="password"
                required
                type="password"
              />
            </div>
            {errorMessage ? (
              <p aria-live="polite" className="text-sm text-alerta bg-alerta/8">
                {errorMessage}
              </p>
            ) : null}
            <Button
              className="w-full"
              disabled={isPending}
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
