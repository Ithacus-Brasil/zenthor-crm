import Link from 'next/link';
import { ptBR } from '@/lib/i18n/pt-BR';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-6">
      <div className="space-y-4 text-center">
        <h1 className="text-3xl font-semibold text-neutral-950">
          {ptBR.notFound.title}
        </h1>
        <Link
          className="text-sm font-medium text-neutral-700 underline"
          href="/"
        >
          {ptBR.notFound.backHome}
        </Link>
      </div>
    </main>
  );
}
