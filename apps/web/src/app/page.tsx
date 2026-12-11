import { formatCurrencyBRL, formatDateBR } from '@zenthor/core';

export const dynamic = 'force-dynamic';

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-3xl font-semibold">Zenthor CRM — em construção</h1>
      <p>
        Exemplo de valor: <strong>{formatCurrencyBRL(13990)}</strong>
      </p>
      <p>Hoje: {formatDateBR(new Date())}</p>
    </main>
  );
}
