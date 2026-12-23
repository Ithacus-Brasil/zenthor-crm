import { NavTabs } from '@/components/ui/nav-tabs';
import { ptBR } from '@/lib/i18n/pt-BR';

type UsersSettingsTabsProps = {
  active: 'users' | 'profiles';
};

export function UsersSettingsTabs({ active }: UsersSettingsTabsProps) {
  return (
    <NavTabs
      aria-label={ptBR.settings.users.title}
      items={[
        {
          href: '/ajustes/usuarios',
          label: ptBR.settings.users.tabTitle,
          active: active === 'users',
        },
        {
          href: '/ajustes/usuarios/perfis',
          label: ptBR.settings.profiles.tabTitle,
          active: active === 'profiles',
        },
      ]}
    />
  );
}
