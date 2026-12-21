import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { ImportContactsForm } from '@/components/contacts/import-contacts-form';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';

export default async function ContactImportPage() {
  const user = await getCurrentUser();

  if (!user.permissions.includes('contacts.import')) {
    notFound();
  }

  return (
    <div className="w-full min-w-0 space-y-4">
      <PageHeader
        subtitle={ptBR.contacts.import.subtitle}
        title={ptBR.contacts.import.title}
      />
      <ImportContactsForm />
    </div>
  );
}
