'use client';

import Link from 'next/link';
import { formatPhoneBR } from '@zenthor/core';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { ConversationListRow } from '@/lib/conversations/query';

type ContactPanelProps = {
  conversation: ConversationListRow | null;
};

function formatCreatedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function originLabel(sourceType: string | null) {
  if (
    sourceType === 'seeds' ||
    sourceType === 'nets' ||
    sourceType === 'spears'
  ) {
    return ptBR.settings.sources.groups[sourceType];
  }
  return ptBR.contacts.unknown;
}

function valueForAssignee(conversation: ConversationListRow) {
  const contact = conversation.contact;
  if (contact?.assignee_kind === 'ai') return 'IA';
  return contact?.assignee?.full_name ?? ptBR.contacts.unknown;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-start gap-2 py-1.5 text-[13px]">
      <span className="text-texto2">{label}</span>
      <span className="break-words text-right font-medium text-marinho">
        {value}
      </span>
    </div>
  );
}

export function ContactPanel({ conversation }: ContactPanelProps) {
  if (!conversation?.contact) {
    return <aside aria-label="Dados do contato" className="h-full bg-branco" />;
  }

  const contact = conversation.contact;
  const name =
    contact.name ??
    (contact.phone_e164 ? formatPhoneBR(contact.phone_e164) : 'Contato');
  const model = contact.model
    ? [contact.model.brand, contact.model.model, contact.model.version]
        .filter(Boolean)
        .join(' ')
    : ptBR.contacts.unknown;
  const funnel =
    contact.stage?.phase === 'presales'
      ? ptBR.conversations.contactPanel.presales
      : contact.stage?.phase === 'sales'
        ? ptBR.conversations.contactPanel.sales
        : ptBR.contacts.unknown;
  const sinceDate = formatCreatedDate(contact.created_at);

  return (
    <aside
      aria-label="Dados do contato"
      className="flex h-full min-h-0 flex-col border-l border-fio bg-branco"
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <div className="flex items-center gap-3">
          <Avatar className="text-[15px]" name={name} size={48} />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[18px] font-semibold text-marinho">
              {name}
            </h2>
            <p className="mt-1 text-[12px] text-texto2">
              {[
                contact.city,
                sinceDate
                  ? `${ptBR.conversations.contactPanel.since} ${sinceDate}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <section className="mt-7 border-t border-fio pt-4">
          <h3 className="text-[12px] font-medium text-texto2">
            {ptBR.conversations.contactPanel.business}
          </h3>
          <div className="mt-2">
            <InfoRow
              label={ptBR.conversations.contactPanel.funnel}
              value={funnel}
            />
            <InfoRow
              label={ptBR.conversations.contactPanel.stage}
              value={contact.stage?.name ?? ptBR.contacts.unknown}
            />
            <InfoRow
              label={ptBR.conversations.contactPanel.assignee}
              value={valueForAssignee(conversation)}
            />
            <InfoRow
              label={ptBR.conversations.contactPanel.source}
              value={originLabel(contact.source_type)}
            />
          </div>
        </section>

        <section className="mt-6 border-t border-fio pt-4">
          <h3 className="text-[12px] font-medium text-texto2">
            {ptBR.conversations.contactPanel.interest}
          </h3>
          <div className="mt-2">
            <InfoRow
              label={ptBR.conversations.contactPanel.model}
              value={model}
            />
          </div>
        </section>
      </div>

      <div className="shrink-0 border-t border-fio p-4">
        <Button asChild className="w-full" variant="secondary">
          <Link href={`/contatos/${contact.id}`}>
            {ptBR.conversations.contactPanel.openContact}
          </Link>
        </Button>
      </div>
    </aside>
  );
}
