import type { Metadata } from 'next';
import { safeNextPath } from '@/lib/auth/redirect';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
  title: 'Entrar — Zenthor CRM',
};

type LoginPageProps = {
  searchParams: Promise<{
    error?: string | string[];
    next?: string | string[];
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;

  return (
    <LoginForm
      nextPath={safeNextPath(next)}
      showInactiveError={error === 'inactive'}
    />
  );
}
