import {
  canAccess,
  navItems,
  type SubNavGroup,
  type SubNavItem,
} from '@/lib/navigation';
import { settingsNavGroups as settingsNavData } from './navigation-data';

export const settingsNavGroups: SubNavGroup[] = settingsNavData;

const settingsItems = settingsNavGroups.flatMap(({ items }) => items);
const settingsEntry = navItems.find(({ href }) => href === '/ajustes');

export function canAccessSettingsTab(
  href: string,
  permissions: string[],
): boolean {
  const tab = settingsItems.find(
    (item) => item.href === href || href.startsWith(`${item.href}/`),
  );

  return tab !== undefined && canAccess(tab, permissions);
}

export function visibleSettingsGroups(permissions: string[]): SubNavGroup[] {
  if (!settingsEntry || !canAccess(settingsEntry, permissions)) return [];

  return settingsNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccess(item, permissions)),
    }))
    .filter(({ items }) => items.length > 0);
}

export function visibleSettingsTabs(permissions: string[]): SubNavItem[] {
  return visibleSettingsGroups(permissions).flatMap(({ items }) => items);
}
