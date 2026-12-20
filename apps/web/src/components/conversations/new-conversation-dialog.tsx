'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { startConversationAction } from '@/app/(app)/conversas/start-conversation-action';
import { searchTaskContactsAction } from '@/app/(app)/tarefas/actions';
import { ContactSearchCombobox } from '@/components/contacts/contact-search-combobox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { VisitContactOption } from '@/lib/visits/types';
import { ptBR } from '@/lib/i18n/pt-BR';

type Mode = 'contact' | 'phone';

type NewConversationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const copy = ptBR.conversations.newConversation;
const formId = 'new-conversation-form';

export function NewConversationDialog({
  open,
  onOpenChange,
}: NewConversationDialogProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('contact');
  const [contact, setContact] = useState<VisitContactOption | null>(null);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function changeMode(nextMode: Mode) {
    setMode(nextMode);
    setError(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    let input: { contactId: string } | { phone: string; name?: string };
    if (mode === 'contact') {
      if (!contact) {
        setError(copy.contactRequired);
        return;
      }
      input = { contactId: contact.id };
    } else {
      const trimmedPhone = phone.trim();
      if (!trimmedPhone) {
        setError(copy.phoneRequired);
        return;
      }
      const trimmedName = name.trim();
      input = trimmedName
        ? { phone: trimmedPhone, name: trimmedName }
        : { phone: trimmedPhone };
    }

    setError(null);
    startTransition(async () => {
      try {
        const result = await startConversationAction(input);
        if (!result.ok) {
          setError(copy.errors[result.error]);
          return;
        }
        onOpenChange(false);
        router.push(`/conversas/${encodeURIComponent(result.conversationId)}`);
      } catch {
        setError(copy.errors.failed);
      }
    });
  }

  return (
    <Modal
      cancelDisabled={pending}
      confirmDisabled={pending}
      confirmForm={formId}
      confirmLabel={copy.submit}
      confirmType="submit"
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
      open={open}
      subtitle={copy.subtitle}
      title={copy.title}
    >
      <form className="space-y-4" id={formId} noValidate onSubmit={submit}>
        <SegmentedControl
          aria-label={copy.modeLabel}
          onValueChange={changeMode}
          options={[
            { value: 'contact', label: copy.existingContact },
            { value: 'phone', label: copy.newNumber },
          ]}
          value={mode}
        />

        {mode === 'contact' ? (
          <ContactSearchCombobox
            contact={contact}
            disabled={pending}
            id="new-conversation-contact"
            label={copy.contact}
            onChange={(nextContact) => {
              setContact(nextContact);
              setError(null);
            }}
            searchAction={searchTaskContactsAction}
          />
        ) : (
          <div className="space-y-4">
            <Field helper={copy.phoneHelper} label={copy.phone} required>
              <Input
                autoComplete="off"
                disabled={pending}
                id="new-conversation-phone"
                inputMode="tel"
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError(null);
                }}
                placeholder={copy.phonePlaceholder}
                type="tel"
                value={phone}
              />
            </Field>
            <Field label={copy.name}>
              <Input
                autoComplete="off"
                disabled={pending}
                id="new-conversation-name"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                placeholder={copy.namePlaceholder}
                value={name}
              />
            </Field>
          </div>
        )}

        {error ? (
          <p className="text-size-caption text-alerta" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
