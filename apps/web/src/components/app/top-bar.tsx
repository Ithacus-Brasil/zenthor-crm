import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { signOutAction } from '@/app/actions';
import type { CurrentUser } from '@/lib/auth/current-user';
import { ptBR } from '@/lib/i18n/pt-BR';

type TopBarProps = {
  user: Pick<CurrentUser, 'fullName' | 'roleName'>;
};

export function TopBar({ user }: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-end border-b border-neutral-200 bg-white px-4 pl-14 md:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <span className="hidden rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs text-neutral-600 sm:inline-flex">
          {ptBR.shell.whatsappNotConnected}
        </span>
        <Button
          aria-label={ptBR.shell.notifications}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Bell aria-hidden="true" />
        </Button>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-medium text-neutral-950">
            {user.fullName}
          </p>
          <p className="truncate text-xs text-neutral-500">{user.roleName}</p>
        </div>
        <form action={signOutAction}>
          <Button size="sm" type="submit" variant="outline">
            {ptBR.shell.signOut}
          </Button>
        </form>
      </div>
    </header>
  );
}
