'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveProductSellerNotesAction } from '@/app/(app)/ia/actions';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

const copy = ptBR.inventory.productSellerNotes;

export function ProductSellerNotesCard({
  initialNotes,
  productId,
}: {
  initialNotes: string;
  productId: string;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes);
  const [savedNotes, setSavedNotes] = useState(initialNotes);
  const [pending, setPending] = useState(false);
  const dirty = notes !== savedNotes;

  async function save() {
    setPending(true);
    try {
      const result = await saveProductSellerNotesAction([
        { product_id: productId, notes },
      ]);
      if ('error' in result) {
        notify.error(result.error);
        return;
      }
      setSavedNotes(notes);
      notify.success(ptBR.aiSettings.common.saveSuccess);
      router.refresh();
    } catch {
      notify.error(ptBR.aiSettings.common.saveError);
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Textarea
          aria-label={copy.title}
          maxLength={1500}
          onChange={(event) => setNotes(event.target.value)}
          value={notes}
        />
      </CardContent>
      <CardFooter className="flex justify-end">
        <Button disabled={!dirty || pending} onClick={save} type="button">
          {copy.save}
        </Button>
      </CardFooter>
    </Card>
  );
}
