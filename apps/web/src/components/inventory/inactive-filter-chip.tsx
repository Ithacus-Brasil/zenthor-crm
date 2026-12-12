'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Chip } from '@/components/ui/chip';
import { ptBR } from '@/lib/i18n/pt-BR';

export function InactiveFilterChip({ selected }: { selected: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Chip
      disabled={pending}
      onSelectedChange={() =>
        startTransition(() =>
          router.push(selected ? '/estoque' : '/estoque?inativos=1'),
        )
      }
      selected={selected}
    >
      {ptBR.inventory.showInactive}
    </Chip>
  );
}
