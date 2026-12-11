import { ptBR } from '@/lib/i18n/pt-BR';

type PlaceholderPageProps = {
  title: string;
};

export function PlaceholderPage({ title }: PlaceholderPageProps) {
  return (
    <section className="space-y-2" aria-labelledby="page-title">
      <h1 id="page-title" className="text-2xl font-semibold text-neutral-950">
        {title}
      </h1>
      <p className="text-neutral-600">{ptBR.shell.comingSoon}</p>
    </section>
  );
}
