import type { ReactNode } from 'react';
import { List, User } from 'lucide-react';
import { SubNavLayout } from '@/components/app/sub-nav-layout';
import { NewSavedListDialog } from '@/components/contacts/new-saved-list-dialog';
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
  const [allContacts, myContacts, savedListsResult] = await Promise.all([
    supabase.from('contacts').select('id', { count: 'exact', head: true }),
    supabase
      .from('contacts')
      .select('id', { count: 'exact', head: true })
      .eq('assignee_user_id', user.id),
    supabase
      .from('saved_lists')
      .select('id, name, owner_id, shared, filters')
      .order('name'),
  ]);
  const savedLists = (savedListsResult.data ?? [])
    .map((list) => ({ ...list, count: 0 }))
    .sort((first, second) => {
      const ownershipOrder =
        Number(second.owner_id === user.id) -
        Number(first.owner_id === user.id);
      return (
        ownershipOrder ||
        first.name.localeCompare(second.name, 'pt-BR', {
          sensitivity: 'base',
        })
      );
    });
  const savedListCounts = await Promise.all(
    savedLists.map(async (list) => {
      const { count } = await supabase.rpc(
        'list_contacts',
        { p_filters: list.filters },
        { count: 'exact', head: true },
      );
      return [list.id, count ?? 0] as const;
    }),
  );
  const savedListCountById = new Map(savedListCounts);
  const groups: SubNavGroup[] = [
    {
      label: '',
      items: [
        {
          href: '/contatos',
          label: ptBR.contacts.allContacts,
          count: allContacts.count ?? 0,
          exact: true,
          icon: <User aria-hidden="true" className="h-4 w-4 shrink-0" />,
          inactiveQuery: { responsavel: 'eu' },
        },
        {
          href: '/contatos?responsavel=eu',
          label: ptBR.contacts.myContacts,
          count: myContacts.count ?? 0,
          exact: true,
          icon: <User aria-hidden="true" className="h-4 w-4 shrink-0" />,
          activeQuery: { responsavel: 'eu' },
        },
      ],
    },
    {
      label: ptBR.contacts.savedLists,
      items: savedLists.map((list) => ({
        href: `/contatos/listas/${list.id}`,
        label: list.name,
        count: savedListCountById.get(list.id) ?? 0,
        icon: <List aria-hidden="true" className="h-4 w-4 shrink-0" />,
        wrap: true,
      })),
      description:
        savedLists.length === 0
          ? ptBR.contacts.savedListsPlaceholder
          : undefined,
      action: (
        <NewSavedListDialog
          canShare={user.permissions.includes('contacts.view_all')}
          currentUserId={user.id}
        />
      ),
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
