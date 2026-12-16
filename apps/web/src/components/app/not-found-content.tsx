import Link from 'next/link';
import { SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ptBR } from '@/lib/i18n/pt-BR';

type NotFoundContentProps = {
  action?: ReactNode;
};

export function NotFoundContent({ action }: NotFoundContentProps) {
  return (
    <EmptyState
      action={
        action ?? (
          <Button asChild variant="primary">
            <Link href="/conversas">{ptBR.notFound.goToConversations}</Link>
          </Button>
        )
      }
      description={ptBR.notFound.description}
      icon={SearchX}
      title={ptBR.notFound.title}
    />
  );
}
