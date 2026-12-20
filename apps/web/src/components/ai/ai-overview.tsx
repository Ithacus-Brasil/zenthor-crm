import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { AiPageFooter, AiPageHeader } from '@/components/ai/ai-page-header';
import { Card } from '@/components/ui/card';
import { ptBR } from '@/lib/i18n/pt-BR';

export type AiOverviewSummary = {
  responseCount: number;
  testCount: number;
  costUsd: number;
};

const sections = [
  {
    href: '/ia/passagem',
    label: ptBR.aiSettings.navigation.handoff,
    description: ptBR.aiSettings.pages.overview.sections.handoff,
  },
  {
    href: '/ia/pagamento',
    label: ptBR.aiSettings.navigation.payment,
    description: ptBR.aiSettings.pages.overview.sections.payment,
  },
  {
    href: '/ia/perguntas-frequentes',
    label: ptBR.aiSettings.navigation.faqs,
    description: ptBR.aiSettings.pages.overview.sections.faqs,
  },
  {
    href: '/ajustes/mensagens-automaticas',
    label: ptBR.aiSettings.navigation.automations,
    description: ptBR.aiSettings.pages.overview.sections.automations,
  },
] as const;

const integerFormatter = new Intl.NumberFormat('pt-BR');

function formatCost(value: number): string {
  return `US$ ${value.toFixed(2).replace('.', ',')}`;
}

export function AiOverview({
  enabled,
  summary,
  updatedLabel,
}: {
  enabled: boolean;
  summary: AiOverviewSummary | null;
  updatedLabel: string;
}) {
  const copy = ptBR.aiSettings.pages.overview;
  const stats = summary
    ? [
        [copy.responses, integerFormatter.format(summary.responseCount)],
        [copy.tests, integerFormatter.format(summary.testCount)],
        [copy.cost, formatCost(summary.costUsd)],
      ]
    : [];

  return (
    <div className="w-full max-w-form-ai space-y-4">
      <AiPageHeader
        description={copy.description}
        enabled={enabled}
        title={copy.title}
      />
      <Card className="px-5 py-4.5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-size-card-subtitle font-semibold text-marinho">
              {copy.monthTitle}
            </h2>
            <p className="mt-1 text-size-caption text-texto2">
              {copy.monthDescription}
            </p>
          </div>
          <Link
            className="shrink-0 rounded-control text-size-label font-semibold text-marinho underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none"
            href="/ia/registros"
          >
            {copy.viewLogs}
          </Link>
        </div>
        {summary ? (
          <dl className="mt-3 grid grid-cols-3 border-t border-fio pt-3">
            {stats.map(([label, value]) => (
              <div className="min-w-0" key={label}>
                <dt className="text-size-caption font-medium text-texto2">
                  {label}
                </dt>
                <dd className="mt-1 text-size-metric font-bold text-marinho">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 border-t border-fio pt-3 text-size-label text-texto2">
            {copy.summaryError}
          </p>
        )}
      </Card>
      <Card className="px-5 py-4.5">
        <h2 className="text-size-card-subtitle font-semibold text-marinho">
          {copy.sectionsTitle}
        </h2>
        <p className="mt-1 text-size-caption text-texto2">
          {copy.sectionsDescription}
        </p>
        <ul className="mt-3">
          {sections.map((section) => (
            <li className="border-t border-fio" key={section.href}>
              <Link
                className="-mx-2 flex items-center gap-3 rounded-control px-2 py-2.5 hover:bg-linha-hover focus-visible:shadow-focus focus-visible:outline-none"
                href={section.href}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-size-label font-medium text-marinho">
                    {section.label}
                  </span>
                  <span className="mt-0.5 block text-size-caption text-texto2">
                    {section.description}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="shrink-0 text-texto2"
                  size={16}
                />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <AiPageFooter text={updatedLabel} />
    </div>
  );
}
