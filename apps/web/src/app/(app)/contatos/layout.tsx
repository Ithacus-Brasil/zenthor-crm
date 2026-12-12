import type { ReactNode } from 'react';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { WhatsappDisconnectedBanner } from '@/components/app/whatsapp-disconnected-banner';
import { getCurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';
import type { SubNavGroup } from '@/lib/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function ContactsLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [user, supabase] = await Promise.all([
    getCurrentUser(),
    createClient(),
  ]);
  const [allContacts, myContacts] = await Promise.all([
    supabase.from('contacts').select('id', { count: 'exact', head: true }),
    supabase
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('assignee_user_id', user.id),
  ]);
  const groups: SubNavGroup[] = [
    {
      label: '',
      items: [
        {
          href: '/contatos',
          label: ptBR.contacts.allContacts,
          count: allContacts.count ?? 0,
          inactiveQuery: { responsavel: 'eu' },
        },
        {
          href: '/contatos?responsavel=eu',
          label: ptBR.contacts.myContacts,
          count: myContacts.count ?? 0,
          activeQuery: { responsavel: 'eu' },
        },
      ],
    },
    {
      label: ptBR.contacts.savedLists,
      items: [],
      description: ptBR.contacts.savedListsPlaceholder,
    },
  ];

  return (
    <SubNavLayout
      contentHeader={
        <WhatsappDisconnectedBanner
          canManageWhatsapp={user.permissions.includes('whatsapp.manage')}
        />
      }
      groups={groups}
      navigationLabel={ptBR.contacts.subnavLabel}
      title={ptBR.contacts.title}
    >
      {children}
    </SubNavLayout>
  );
}
