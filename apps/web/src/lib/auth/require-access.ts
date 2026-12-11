import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/current-user';
import { canAccess, navItems } from '@/lib/navigation';

export async function requireAccess(href: string) {
  const user = await getCurrentUser();
  const item = navItems.find((navItem) => navItem.href === href);

  if (!item || !canAccess(item, user.permissions)) {
    notFound();
  }

  return user;
}
