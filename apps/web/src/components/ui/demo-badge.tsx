import { ptBR } from '@/lib/i18n/pt-BR';
import { Tag } from './tag';

function DemoBadge() {
  return (
    <Tag
      aria-label={ptBR.demoBadge.ariaLabel}
      className="border border-fio bg-branco text-meta text-marinho"
    >
      {ptBR.demoBadge.label}
    </Tag>
  );
}

export { DemoBadge };
