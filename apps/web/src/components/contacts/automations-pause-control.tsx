'use client';

import { useEffect, useState, useTransition } from 'react';
import { updateContactAutomationsPausedAction } from '@/app/(app)/contatos/actions';
import { Badge } from '@/components/ui/badge';
import { Toggle } from '@/components/ui/toggle';
import { ptBR } from '@/lib/i18n/pt-BR';

export function AutomationsPauseControl({
  contactId,
  onUpdated,
  paused: initialPaused,
}: {
  contactId: string;
  onUpdated: () => void;
  paused: boolean;
}) {
  const [paused, setPaused] = useState(initialPaused);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const controlId = `contact-automations-paused-${contactId}`;

  useEffect(() => setPaused(initialPaused), [initialPaused]);

  function updatePaused(nextPaused: boolean) {
    const previous = paused;
    setPaused(nextPaused);
    setError(null);
    startTransition(() => {
      void updateContactAutomationsPausedAction(contactId, nextPaused)
        .then((result) => {
          if (result?.ok) {
            onUpdated();
          } else {
            setPaused(previous);
            setError(result?.error ?? ptBR.contacts.errors.save);
          }
        })
        .catch(() => {
          setPaused(previous);
          setError(ptBR.contacts.errors.save);
        });
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label
        className="text-[13px] font-medium text-marinho"
        htmlFor={controlId}
      >
        {ptBR.conversations.contactPanel.pauseAutomations}
      </label>
      <div className="flex items-center gap-2">
        {paused ? (
          <Badge
            className="border-atencao/20 bg-atencao/8 text-atencao"
            variant="outline"
          >
            {ptBR.conversations.contactPanel.automationsPaused}
          </Badge>
        ) : null}
        <Toggle
          aria-label={ptBR.conversations.contactPanel.pauseAutomations}
          checked={paused}
          disabled={pending}
          id={controlId}
          onCheckedChange={updatePaused}
        />
      </div>
      {error ? (
        <p className="basis-full text-[12px] text-alerta" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
