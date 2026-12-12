import Link from 'next/link';
import { ptBR } from '@/lib/i18n/pt-BR';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-fundo p-6">
      <div className="space-y-4 text-center">
        <h1 className="text-3xl font-semibold text-marinho">
          {ptBR.notFound.title}
        </h1>
        <Link className="text-sm font-medium text-marinho underline" href="/">
          {ptBR.notFound.backHome}
        </Link>
      </div>
    </main>
  );
}
