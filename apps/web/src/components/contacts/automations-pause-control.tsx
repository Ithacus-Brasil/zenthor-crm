'use client';

import { useEffect, useState, useTransition } from 'react';
import { updateContactAutomationsPausedAction } from '@/app/(app)/contatos/actions';
import { Badge } from '@/components/ui/badge';
import { Toggle } from '@/components/ui/toggle';
import { ptBR } from '@/lib/i18n/pt-BR';
import { notify } from '@/lib/notify';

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
  const [pending, startTransition] = useTransition();
  const controlId = `contact-automations-paused-${contactId}`;

  useEffect(() => setPaused(initialPaused), [initialPaused]);

  function updatePaused(nextPaused: boolean) {
    const previous = paused;
    setPaused(nextPaused);
    startTransition(() => {
      void updateContactAutomationsPausedAction(contactId, nextPaused)
        .then((result) => {
          if (result?.ok) {
            notify.success(
              nextPaused
                ? ptBR.conversations.contactPanel.automationsPaused
                : ptBR.conversations.contactPanel.automationsResumed,
            );
            onUpdated();
          } else {
            setPaused(previous);
            notify.error(result?.error ?? ptBR.contacts.errors.save);
          }
        })
        .catch(() => {
          setPaused(previous);
          notify.error(ptBR.contacts.errors.save);
        });
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label
        className="text-size-label font-medium text-marinho"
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
    </div>
  );
}
